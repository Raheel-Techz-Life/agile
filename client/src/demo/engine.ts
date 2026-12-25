/**
 * Demo mode: a small stand-in for the API that runs in the browser, for hosting the site without a server or database.
 * It answers the same paths with the same rules (minimum step, no self-bids, 2-minute extension, idempotent retries)
 * and keeps everything in localStorage. Bids take a browser-wide lock, so two tabs signed in as different people can
 * bid against each other and only one can win a price. It is not secure and not shared between devices.
 */
import { ApiError, CATEGORIES } from '../api';
import { assess } from './detector';
import { DemoBid, DemoLot, DemoUser, RIVALS, USERS, newId, seedLots } from './seed';

interface LogRow { id: string; userId: string; at: number; lotId: string; title: string; amountPaise: number; pricePaise: number; result: 'Accepted' | 'Too low' | 'Closed' }
interface State { users: DemoUser[]; lots: DemoLot[]; bids: DemoBid[]; log: LogRow[]; reviews: Record<string, { reviewStatus: string; adminDecision?: { note: string; at: string } }> }
type Ev = { type: string; auctionId: string; [k: string]: any };

const STORE = 'bidshield-demo-v1', SESSION = 'bidshield-demo-user', EXTEND_MS = 120_000;
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
const iso = (t: number) => new Date(t).toISOString();
const fail = (status: number, message: string, data: object = {}): never => { throw new ApiError(status, message, undefined, { error: message, ...data }); };

// ---- storage
let memory: string | null = null; // used when the browser blocks localStorage
const fresh = (): State => ({ users: [...USERS], ...seedLots(), log: [], reviews: {} });
function read(): State {
  let raw = memory; try { raw = localStorage.getItem(STORE) ?? memory; } catch { /* blocked */ }
  if (raw) try { return JSON.parse(raw); } catch { /* damaged: start again */ }
  const s = fresh(); write(s); return s;
}
function write(s: State) { memory = JSON.stringify(s); try { localStorage.setItem(STORE, memory); } catch { /* full or blocked: memory still has it */ } }
export function resetDemo() { memory = null; try { localStorage.removeItem(STORE); sessionStorage.removeItem(SESSION); } catch { /* blocked */ } }

// The signed-in person is per tab, so two tabs can be two bidders.
let sessionId: string | null = null; try { sessionId = sessionStorage.getItem(SESSION); } catch { /* blocked */ }
function setSession(id: string | null) { sessionId = id; try { id ? sessionStorage.setItem(SESSION, id) : sessionStorage.removeItem(SESSION); } catch { /* blocked */ } }

// ---- events, shared with other tabs
const listeners = new Set<(e: Ev) => void>();
const channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(STORE);
if (channel) channel.onmessage = m => listeners.forEach(fn => fn(m.data));
const publish = (e: Ev) => { listeners.forEach(fn => fn(e)); channel?.postMessage(e); };

/** Runs one change at a time across all tabs, saves it, then announces it. */
async function change<T>(fn: (s: State, now: number, events: Ev[]) => T): Promise<T> {
  const run = () => {
    const s = read(), events: Ev[] = [], now = Date.now();
    closeExpired(s, now, events);
    try { return fn(s, now, events); } finally { write(s); events.forEach(publish); }
  };
  return navigator.locks ? navigator.locks.request(STORE, run) as Promise<T> : run();
}
function closeExpired(s: State, now: number, events: Ev[]) {
  for (const l of s.lots) if (l.status === 'Active' && l.endTime <= now) {
    l.status = 'Ended'; l.winnerId = l.leadingBidderId; l.finalPricePaise = l.leadingBidderId ? l.currentPricePaise : null;
    events.push({ type: 'ended', auctionId: l.id, winner: person(s, l.winnerId), finalPricePaise: l.finalPricePaise });
  }
  if (s.lots.filter(l => l.status === 'Active').length < 4) { const more = seedLots(now, false); s.lots.push(...more.lots); s.bids.push(...more.bids); }
}

// ---- shapes the pages expect
const person = (s: State, id: string | null) => { const u = id && s.users.find(x => x.id === id); return u ? { id: u.id, name: u.name } : null; };
const shape = (s: State, l: DemoLot) => ({ id: l.id, seller: person(s, l.sellerId) ?? { id: l.sellerId, name: 'Unknown' }, title: l.title, description: l.description, category: l.category,
  startingPricePaise: l.startingPricePaise, currentPricePaise: l.currentPricePaise, minIncrementPaise: l.minIncrementPaise, bidCount: l.bidCount, leadingBidderId: l.leadingBidderId,
  startTime: iso(l.createdAt), endTime: iso(l.endTime), status: l.status, winner: person(s, l.winnerId), finalPricePaise: l.finalPricePaise });
const publicUser = (u: DemoUser) => ({ id: u.id, name: u.name, role: u.role });
const me = (s: State) => s.users.find(u => u.id === sessionId) ?? fail(401, 'Please log in.');
const find = (s: State, id: string) => s.lots.find(l => l.id === id) ?? fail(404, 'Auction not found.');
const alerts = (s: State) => s.lots.map(l => ({ l, bids: s.bids.filter(b => b.lotId === l.id) }))
  .map(({ l, bids }) => ({ _id: l.id, auction: { _id: l.id, title: l.title, status: l.status }, ...assess(bids.map(b => ({ bidder: b.bidderId, amountPaise: b.amountPaise, at: b.at })), l.startingPricePaise),
    detectorVersion: 'demo', assessedAt: iso(Math.max(l.createdAt, ...bids.map(b => b.at))), ...(s.reviews[l.id] ?? { reviewStatus: 'Pending' }) }))
  .filter(a => a.riskCategory !== 'Low').sort((a, b) => b.riskScore - a.riskScore);

// ---- bidding
function bid(s: State, now: number, events: Ev[], lotId: string, bidder: DemoUser, amountPaise: number, key: string) {
  const l = find(s, lotId);
  const prior = s.bids.find(b => b.bidderId === bidder.id && b.key === key);
  if (prior) return { bid: { id: prior.id, amountPaise: prior.amountPaise, at: iso(prior.at) }, replayed: true };
  if (l.sellerId === bidder.id) fail(403, 'You cannot bid on your own auction.');
  if (!Number.isInteger(amountPaise) || amountPaise <= 0) fail(400, 'Enter a valid amount.');
  const human = bidder.id === sessionId, price = { currentPricePaise: l.currentPricePaise, minimumPaise: l.currentPricePaise + l.minIncrementPaise };
  const note = (result: LogRow['result']) => { if (human) s.log = [{ id: newId(), userId: bidder.id, at: now, lotId, title: l.title, amountPaise, pricePaise: price.currentPricePaise, result }, ...s.log].slice(0, 200); };
  if (l.status !== 'Active') { note('Closed'); fail(409, 'This auction is not accepting bids.', { code: 'AUCTION_CLOSED' }); }
  if (amountPaise < price.minimumPaise) { note('Too low'); fail(409, 'Your bid is below the minimum.', { code: 'BID_TOO_LOW', ...price }); }
  const extended = now + EXTEND_MS > l.endTime;
  Object.assign(l, { currentPricePaise: amountPaise, leadingBidderId: bidder.id, bidCount: l.bidCount + 1, endTime: Math.max(l.endTime, now + EXTEND_MS) });
  const b: DemoBid = { id: newId(), lotId, bidderId: bidder.id, amountPaise, at: now, key }; s.bids.push(b); note('Accepted');
  events.push({ type: 'bid', auctionId: lotId, bid: { id: b.id, bidder: bidder.name, bidderId: bidder.id, amountPaise, at: iso(now) }, currentPricePaise: amountPaise, bidCount: l.bidCount,
    leadingBidderId: bidder.id, endTime: iso(l.endTime), minimumNextPaise: amountPaise + l.minIncrementPaise, extended });
  return { bid: { id: b.id, amountPaise, at: iso(now) }, replayed: false, ...(extended ? { extendedTo: iso(l.endTime) } : {}) };
}

// ---- requests
export async function demoApi(path: string, opts: { method?: string; body?: any; headers?: Record<string, string> } = {}): Promise<any> {
  start();
  const [route, query = ''] = path.split('?'), p = route.split('/').filter(Boolean), what = `${opts.method ?? 'GET'} /${p[0]}`, body = opts.body ?? {};
  if (what === 'POST /auctions' && p[2] === 'bids') await sleep(250);
  return change((s, now, events) => {
    if (p[0] === 'auth') {
      if (p[1] === 'me') { const u = s.users.find(x => x.id === sessionId); return { user: u ? publicUser(u) : null }; }
      if (p[1] === 'logout') { setSession(null); return { ok: true }; }
      const email = String(body.email).trim().toLowerCase(); let u = s.users.find(x => x.email === email); // the password is never read or stored
      if (p[1] === 'register') { if (u) fail(409, 'Email already registered.'); u = { id: newId(), name: String(body.name).trim() || 'Guest', email, role: 'user' }; s.users.push(u); }
      if (!u) return fail(401, 'No demo account has that email. Register first, or pick one below.');
      setSession(u.id); return { user: publicUser(u) };
    }
    if (what === 'GET /auctions' && !p[1]) {
      const q = new URLSearchParams(query), has = (k: string, v: string) => !q.get(k) || q.get(k) === v, text = (q.get('search') ?? '').toLowerCase();
      return { auctions: s.lots.filter(l => has('category', l.category) && has('status', l.status) && l.title.toLowerCase().includes(text)).sort((a, b) => b.createdAt - a.createdAt).slice(0, 100).map(l => shape(s, l)) };
    }
    if (what === 'GET /auctions') {
      const l = find(s, p[1]), bids = s.bids.filter(b => b.lotId === l.id).sort((a, b) => b.amountPaise - a.amountPaise);
      return { auction: shape(s, l), viewers: viewers(l.id), serverTime: iso(now), bids: bids.map(b => ({ id: b.id, bidder: person(s, b.bidderId)?.name ?? 'Unknown', bidderId: b.bidderId, amountPaise: b.amountPaise, at: iso(b.at) })),
        outcome: l.status !== 'Ended' ? null : l.winnerId ? { winner: person(s, l.winnerId), finalPricePaise: l.finalPricePaise } : { winner: null, message: 'No bids were placed; no winner determined.' } };
    }
    if (what === 'POST /auctions') {
      const u = me(s);
      if (p[2] === 'bids') return bid(s, now, events, p[1], u, body.amountPaise, opts.headers?.['Idempotency-Key'] ?? newId());
      if (p[2] === 'cancel') {
        const l = find(s, p[1]); if (l.sellerId !== u.id) fail(403, 'Only the seller can cancel this auction.');
        if (l.status !== 'Active' || l.bidCount) fail(409, 'Only an active auction with no bids can be cancelled.');
        l.status = 'Cancelled'; events.push({ type: 'cancelled', auctionId: l.id }); return { auction: shape(s, l) };
      }
      const start = body.startingPricePaise, end = new Date(body.endTime).getTime();
      if (!Number.isInteger(start) || start < 100 || !CATEGORIES.includes(body.category) || String(body.title).trim().length < 3) fail(400, 'Check the title, category and opening price.');
      if (!(end > now + 60_000)) fail(400, 'End time must be at least one minute in the future.');
      const step = Math.max(100, Math.round(start * 0.02 / 1000) * 1000);
      const l: DemoLot = { id: newId(), sellerId: u.id, title: body.title, description: body.description ?? '', category: body.category, startingPricePaise: start, currentPricePaise: start, minIncrementPaise: step, bidCount: 0,
        leadingBidderId: null, createdAt: now, endTime: end, status: 'Active', winnerId: null, finalPricePaise: null, ceilingPaise: start + step * 12 };
      s.lots.push(l); return { auction: shape(s, l) };
    }
    if (p[0] === 'stats') { me(s); return { totalAuctions: s.lots.length, activeAuctions: s.lots.filter(l => l.status === 'Active').length, endedAuctions: s.lots.filter(l => l.status === 'Ended').length, totalAcceptedBids: s.bids.length, flaggedAuctions: alerts(s).length }; }
    if (p[0] === 'me') {
      const u = me(s), mine = new Map<string, DemoBid[]>(); for (const b of s.bids) if (b.bidderId === u.id) mine.set(b.lotId, [...(mine.get(b.lotId) ?? []), b]);
      return { selling: s.lots.filter(l => l.sellerId === u.id).sort((a, b) => b.createdAt - a.createdAt).map(l => shape(s, l)), log: s.log.filter(r => r.userId === u.id).slice(0, 25).map(r => ({ ...r, at: iso(r.at) })),
        bidding: [...mine].map(([id, bs]) => { const l = find(s, id); return { auction: shape(s, l), myHighestPaise: Math.max(...bs.map(b => b.amountPaise)), myBidCount: bs.length, last: Math.max(...bs.map(b => b.at)),
          leading: l.status === 'Active' && l.leadingBidderId === u.id, won: l.status === 'Ended' && l.winnerId === u.id }; }).sort((a, b) => b.last - a.last) };
    }
    if (p[0] === 'admin') {
      if (me(s).role !== 'admin') fail(403, 'Administrators only.');
      if (opts.method === 'PATCH') s.reviews[p[2]] = { reviewStatus: body.reviewStatus, adminDecision: { note: body.note ?? '', at: iso(now) } };
      return { alerts: alerts(s) };
    }
    return fail(404, 'Not found.');
  });
}

// ---- live updates and simulated bidders
const viewers = (id: string) => 3 + ((parseInt(id.slice(-3), 16) + Math.floor(Date.now() / 20_000)) % 9);
export function demoStream(path: string, onEvent: (e: any) => void) {
  start();
  const lotId = path.startsWith('/auctions/') ? path.split('/')[2] : null;
  const fn = (e: Ev) => { if (!lotId || e.auctionId === lotId) onEvent(e); };
  listeners.add(fn);
  const t = lotId ? setInterval(() => onEvent({ type: 'viewers', auctionId: lotId, count: viewers(lotId) }), 5000) : undefined;
  return () => { listeners.delete(fn); clearInterval(t); };
}

let started = false;
/** One tab at a time closes lots and plays the other bidders. */
function start() {
  if (started) return; started = true;
  if (navigator.locks) navigator.locks.request(`${STORE}-house`, () => { runHouse(); return new Promise(() => {}); }); else runHouse();
}
function runHouse() {
  const rivalIds = new Set(RIVALS.map(r => r.id)), pick = <T,>(xs: T[]) => xs[Math.floor(Math.random() * xs.length)];
  const rivalBid = (lotId?: string) => change((s, now, events) => {
    const open = s.lots.filter(l => l.status === 'Active' && (!lotId || l.id === lotId) && l.currentPricePaise + l.minIncrementPaise <= l.ceilingPaise); if (!open.length) return;
    const l = pick(open), who = pick(RIVALS.filter(r => r.id !== l.leadingBidderId && r.id !== l.sellerId));
    const steps = Math.random() < 0.25 && l.currentPricePaise + 2 * l.minIncrementPaise <= l.ceilingPaise ? 2 : 1;
    bid(s, now, events, l.id, who, l.currentPricePaise + steps * l.minIncrementPaise, newId());
  });
  setInterval(() => { change(() => {}); }, 2000); // closes lots on time
  const ambient = () => setTimeout(async () => { await rivalBid(); ambient(); }, 12_000 + Math.random() * 14_000); ambient();
  // Someone answers a visitor's bid within a few seconds, until the price passes what they would pay.
  listeners.add(e => { if (e.type === 'bid' && !rivalIds.has(e.bid.bidderId)) setTimeout(() => rivalBid(e.auctionId), 5000 + Math.random() * 4000); });
}
