// Many people hitting the same auction at once. Every test checks invariants, not timing, so they are deterministic
// in outcome even though the interleavings differ run to run.
import { describe, it, expect, beforeAll, afterAll, inject } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { createApp } from '../src/app.js';
import { Auction, Bid } from '../src/models/index.js';
import { closeIfExpired, closeAllExpired } from '../src/services/auctions.js';

const app = createApp();
const api = '/api/v1';
type Agent = ReturnType<typeof request.agent>;
let seller: Agent, sellerId: string, bidders: { a: Agent; id: string }[] = [], server: Server, base = '';

async function register(name: string) {
  const a = request.agent(server); const r = await a.post(`${api}/auth/register`).send({ name, email: `${name}@c.test`, password: 'password123' });
  expect(r.status).toBe(201); return { a, id: r.body.user.id as string };
}
const mk = (extra: Record<string, unknown> = {}) => Auction.create({ seller: sellerId, title: 'Hot item', category: 'Other', startingPricePaise: 100000,
  currentPricePaise: 100000, minIncrementPaise: 10000, endTime: new Date(Date.now() + 3600_000), ...extra });
const shuffle = <T,>(xs: T[]) => xs.map(x => [Math.random(), x] as const).sort((p, q) => p[0] - q[0]).map(p => p[1]);

/** Consistency every auction must satisfy after any interleaving. */
async function expectConsistent(id: unknown) {
  const a = (await Auction.findById(id))!; const bids = await Bid.find({ auction: id }).sort({ amountPaise: 1 });
  expect(a.bidCount).toBe(bids.length);
  if (bids.length) {
    const top = bids[bids.length - 1];
    expect(a.currentPricePaise).toBe(top.amountPaise); expect(String(a.leadingBidder)).toBe(String(top.bidder));
  } else { expect(a.currentPricePaise).toBe(a.startingPricePaise); }
  for (let i = 1; i < bids.length; i++) expect(bids[i].amountPaise - bids[i - 1].amountPaise).toBeGreaterThanOrEqual(a.minIncrementPaise);
  return { a, bids };
}

/** Minimal SSE client: collects parsed events until stopped. */
async function listen(path: string) {
  const ctrl = new AbortController(); const events: any[] = [];
  const res = await fetch(`${base}${api}${path}`, { signal: ctrl.signal });
  expect(res.status).toBe(200); expect(res.headers.get('content-type')).toMatch(/text\/event-stream/);
  const reader = res.body!.getReader(); const dec = new TextDecoder(); let buf = '';
  (async () => { try { for (;;) { const { value, done } = await reader.read(); if (done) break; buf += dec.decode(value, { stream: true });
    let i; while ((i = buf.indexOf('\n\n')) >= 0) { const chunk = buf.slice(0, i); buf = buf.slice(i + 2);
      const data = chunk.split('\n').find(l => l.startsWith('data: ')); if (data) events.push(JSON.parse(data.slice(6))); } } } catch { /* aborted */ } })();
  const waitFor = async (pred: (e: any) => boolean, ms = 5000) => {
    const t = Date.now(); while (Date.now() - t < ms) { const e = events.find(pred); if (e) return e; await new Promise(r => setTimeout(r, 20)); }
    throw new Error(`event not received; got ${JSON.stringify(events.map(e => e.type))}`);
  };
  return { events, waitFor, close: () => ctrl.abort() };
}

beforeAll(async () => {
  await mongoose.connect(inject('mongoUri')); await mongoose.connection.dropDatabase();
  await Promise.all(Object.values(mongoose.models).map(m => m.syncIndexes()));
  server = app.listen(0); base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`; // one real server, like production
  ({ a: seller, id: sellerId } = await register('cseller'));
  for (let i = 0; i < 8; i++) bidders.push(await register(`bidder${i}`));
});
afterAll(async () => { server?.close(); await mongoose.connection.dropDatabase(); await mongoose.disconnect(); });

describe('many bidders on one auction', () => {
  it('bidding war: 8 bidders fire 48 bids at once; state stays consistent, never 500', async () => {
    for (let round = 0; round < 5; round++) {
      const a = await mk();
      const reqs = shuffle(Array.from({ length: 48 }, (_, k) => ({ who: bidders[k % 8], amount: 110000 + Math.floor(k / 2) * 10000 })));
      const rs = await Promise.all(reqs.map(r => r.who.a.post(`${api}/auctions/${a._id}/bids`).send({ amountPaise: r.amount })));
      const statuses = rs.map(r => r.status);
      expect(statuses.every(s => s === 201 || s === 409)).toBe(true);
      for (const r of rs.filter(r => r.status === 409)) {
        expect(['OUTBID', 'BID_TOO_LOW']).toContain(r.body.code); expect(r.body.minimumPaise).toBe(r.body.currentPricePaise + 10000);
      }
      const { bids } = await expectConsistent(a._id);
      expect(bids.length).toBe(statuses.filter(s => s === 201).length); expect(bids.length).toBeGreaterThan(0);
    }
  });

  it('the same bidder double-clicking (same Idempotency-Key, 10 parallel requests) creates exactly one bid', async () => {
    const a = await mk(); const me = bidders[0].a;
    const rs = await Promise.all(Array.from({ length: 10 }, () => me.post(`${api}/auctions/${a._id}/bids`).set('Idempotency-Key', 'dbl').send({ amountPaise: 150000 })));
    expect(rs.filter(r => r.status === 201)).toHaveLength(1);
    expect(rs.every(r => [200, 201, 409].includes(r.status))).toBe(true);
    const { bids } = await expectConsistent(a._id); expect(bids).toHaveLength(1);
  });

  it('cancel racing a bid (20 rounds): exactly one of them wins', async () => {
    for (let i = 0; i < 20; i++) {
      const a = await mk();
      const [c, b] = await Promise.all([seller.post(`${api}/auctions/${a._id}/cancel`), bidders[i % 8].a.post(`${api}/auctions/${a._id}/bids`).send({ amountPaise: 120000 })]);
      const after = (await Auction.findById(a._id))!; const n = await Bid.countDocuments({ auction: a._id });
      if (c.status === 200) { expect(b.status).toBe(409); expect(after.status).toBe('Cancelled'); expect(n).toBe(0); }
      else { expect(c.status).toBe(409); expect(b.status).toBe(201); expect(after.status).toBe('Active'); expect(n).toBe(1); }
    }
  });
});

describe('the deadline under load', () => {
  it('bids racing the closing sweep: the winner is always the highest accepted bid', async () => {
    for (let round = 0; round < 10; round++) {
      const a = await mk({ endTime: new Date(Date.now() + 150) });
      const bids = bidders.map((b, k) => b.a.post(`${api}/auctions/${a._id}/bids`).send({ amountPaise: 110000 + k * 10000 }));
      const sweeps = Array.from({ length: 6 }, (_, k) => new Promise(r => setTimeout(r, k * 40)).then(() => closeAllExpired()));
      await Promise.all([...bids, ...sweeps]);
      // Anti-sniping extends any auction that took a bid, so force the deadline and close it for real.
      await Auction.updateOne({ _id: a._id, status: 'Active' }, { $set: { endTime: new Date(Date.now() - 1) } }); await closeIfExpired(a._id);
      const { a: final, bids: accepted } = await expectConsistent(a._id);
      expect(final.status).toBe('Ended');
      if (accepted.length) {
        const top = accepted[accepted.length - 1];
        expect(final.finalPricePaise).toBe(top.amountPaise); expect(String(final.winner)).toBe(String(top.bidder));
      } else { expect(final.winner).toBeNull(); }
    }
  });

  it('simultaneous last-second bids all extend the deadline and never shorten it', async () => {
    const a = await mk({ endTime: new Date(Date.now() + 3000) });
    const start = Date.now();
    const rs = await Promise.all(bidders.map((b, k) => b.a.post(`${api}/auctions/${a._id}/bids`).send({ amountPaise: 110000 + k * 10000 })));
    expect(rs.some(r => r.status === 201)).toBe(true);
    const end = (await Auction.findById(a._id))!.endTime.getTime();
    expect(end).toBeGreaterThanOrEqual(start + 119_000); expect(end).toBeLessThanOrEqual(Date.now() + 120_000);
  });

  it('20 parallel closers: exactly one closes the auction', async () => {
    const a = await mk({ endTime: new Date(Date.now() - 1) });
    const rs = await Promise.all(Array.from({ length: 20 }, () => closeIfExpired(a._id)));
    expect(rs.filter(Boolean)).toHaveLength(1);
  });
});

describe('live updates', () => {
  it('watchers see viewer counts, bids, and the end of the auction', async () => {
    const a = await mk(); const id = String(a._id);
    const w1 = await listen(`/auctions/${id}/events`); await w1.waitFor(e => e.type === 'hello');
    const w2 = await listen(`/auctions/${id}/events`); await w2.waitFor(e => e.type === 'hello');
    await w1.waitFor(e => e.type === 'viewers' && e.count === 2);
    const market = await listen('/events'); await market.waitFor(e => e.type === 'hello');

    const r = await bidders[3].a.post(`${api}/auctions/${id}/bids`).send({ amountPaise: 125000 }); expect(r.status).toBe(201);
    for (const w of [w1, w2, market]) {
      const e = await w.waitFor(x => x.type === 'bid' && x.auctionId === id);
      expect(e).toMatchObject({ currentPricePaise: 125000, bidCount: 1, leadingBidderId: bidders[3].id, minimumNextPaise: 135000, bid: { bidder: 'bidder3', amountPaise: 125000 } });
    }
    expect(market.events.some(e => e.type === 'viewers')).toBe(false); // the marketplace stream skips per-auction chatter

    w2.close(); await w1.waitFor(e => e.type === 'viewers' && e.count === 1);
    await Auction.updateOne({ _id: id }, { $set: { endTime: new Date(Date.now() - 1) } }); await closeIfExpired(id);
    const ended = await w1.waitFor(e => e.type === 'ended');
    expect(ended).toMatchObject({ finalPricePaise: 125000, winner: { id: bidders[3].id, name: 'bidder3' } });
    w1.close(); market.close();
  });

  it('a cancelled auction is announced; unknown auctions get 404', async () => {
    const a = await mk(); const w = await listen(`/auctions/${a._id}/events`); await w.waitFor(e => e.type === 'hello');
    expect((await seller.post(`${api}/auctions/${a._id}/cancel`)).status).toBe(200);
    await w.waitFor(e => e.type === 'cancelled'); w.close();
    expect((await request(server).get(`${api}/auctions/${new mongoose.Types.ObjectId()}/events`)).status).toBe(404);
  });
});
