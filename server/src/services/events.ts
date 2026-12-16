// In-process pub/sub for live auction updates, delivered to browsers over Server-Sent Events.
// Single-instance only: running several API processes would need a shared bus (e.g. Redis pub/sub or Mongo change streams).
import { EventEmitter } from 'node:events';
import type { Response } from 'express';

export type AuctionEvent =
  | { type: 'bid'; auctionId: string; bid: { id: string; bidder: string; bidderId: string; amountPaise: number; at: string };
      currentPricePaise: number; bidCount: number; leadingBidderId: string | null; endTime: string; minimumNextPaise: number; extended: boolean }
  | { type: 'ended'; auctionId: string; winner: { id: string; name: string } | null; finalPricePaise: number | null }
  | { type: 'cancelled'; auctionId: string }
  | { type: 'updated'; auctionId: string; title: string; description: string }
  | { type: 'viewers'; auctionId: string; count: number };

const bus = new EventEmitter();
bus.setMaxListeners(0);
const viewers = new Map<string, number>();
let open = 0;
export const MAX_STREAMS = Number(process.env.MAX_SSE_STREAMS ?? 1000);

export function publish(e: AuctionEvent) { bus.emit('event', e); }
export const viewerCount = (auctionId: string) => viewers.get(auctionId) ?? 0;
export const openStreams = () => open;

/**
 * Turns `res` into an SSE stream. `auctionId` limits it to one auction and counts the connection as a viewer;
 * without it the stream carries price/status changes for every auction (used by the marketplace).
 * Returns false (and sends 503) when the server is at its stream limit.
 */
export function stream(res: Response, onClose: (fn: () => void) => void, auctionId?: string) {
  if (open >= MAX_STREAMS) { res.status(503).json({ error: 'Live updates are busy. The page will refresh automatically.' }); return false; }
  open++;
  res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
  const send = (e: AuctionEvent | { type: 'hello'; viewers: number }) => res.write(`event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`);
  res.write('retry: 3000\n\n');

  const setViewers = (delta: number) => {
    if (!auctionId) return;
    const n = Math.max(0, viewerCount(auctionId) + delta);
    if (n) viewers.set(auctionId, n); else viewers.delete(auctionId);
    publish({ type: 'viewers', auctionId, count: n });
  };
  const listener = (e: AuctionEvent) => {
    if (auctionId ? e.auctionId === auctionId : e.type !== 'viewers' && e.type !== 'updated') send(e);
  };
  bus.on('event', listener);
  setViewers(+1);
  send({ type: 'hello', viewers: auctionId ? viewerCount(auctionId) : 0 });
  const ping = setInterval(() => res.write(': ping\n\n'), 25_000); // keeps proxies from closing an idle stream

  let closed = false;
  onClose(() => {
    if (closed) return; closed = true;
    clearInterval(ping); bus.off('event', listener); open--; setViewers(-1);
  });
  return true;
}
