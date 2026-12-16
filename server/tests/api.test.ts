import { describe, it, expect, beforeAll, afterAll, inject } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import argon2 from 'argon2';
import { createApp } from '../src/app.js';
import { User, Auction, Bid, FraudAssessment } from '../src/models/index.js';
import { closeIfExpired } from '../src/services/auctions.js';

const app = createApp();
const api = '/api/v1';
const future = () => new Date(Date.now() + 3600_000).toISOString();
async function login(email: string, password = 'password123') { const a = request.agent(app); const r = await a.post(`${api}/auth/login`).send({ email, password }); expect(r.status).toBe(200); return a; }
async function register(name: string) { const a = request.agent(app); const r = await a.post(`${api}/auth/register`).send({ name, email: `${name}@t.test`, password: 'password123' }); expect(r.status).toBe(201); return { a, id: r.body.user.id as string }; }
async function newAuction(seller: ReturnType<typeof request.agent>, extra = {}) {
  const r = await seller.post(`${api}/auctions`).send({ title: 'Vintage camera', category: 'Electronics', startingPricePaise: 100000, endTime: future(), ...extra }); expect(r.status).toBe(201); return r.body.auction.id as string;
}
let seller: any, buyer: any, buyer2: any, admin: any, sellerId: string;

beforeAll(async () => {
  await mongoose.connect(inject('mongoUri')); await mongoose.connection.dropDatabase();
  await Promise.all(Object.values(mongoose.models).map(m => m.syncIndexes()));
  ({ a: seller, id: sellerId } = await register('seller')); ({ a: buyer } = await register('buyer')); ({ a: buyer2 } = await register('buyer2'));
  await User.create({ name: 'Admin', email: 'admin@t.test', passwordHash: await argon2.hash('password123', { type: argon2.argon2id }), role: 'admin' });
  admin = await login('admin@t.test');
});
afterAll(async () => { await mongoose.connection.dropDatabase(); await mongoose.disconnect(); });

describe('auth', () => {
  it('stores hashed passwords and never returns them', async () => {
    const u = await User.findOne({ email: 'buyer@t.test' }).select('+passwordHash'); expect(u!.passwordHash).toMatch(/^\$argon2id\$/);
    const me = await buyer.get(`${api}/auth/me`); expect(JSON.stringify(me.body)).not.toMatch(/argon2|passwordHash/);
  });
  it('rejects wrong password', async () => {
    expect((await request(app).post(`${api}/auth/login`).send({ email: 'buyer@t.test', password: 'wrongpass1' })).status).toBe(401);
  });
  it('logout clears the session cookie', async () => {
    const a = await login('buyer@t.test');
    expect((await a.get(`${api}/auth/me`)).body.user.name).toBe('buyer');
    expect((await a.post(`${api}/auth/logout`)).status).toBe(200);
    expect((await a.get(`${api}/auth/me`)).body.user).toBeNull();
  });
  it('rejects a duplicate email registration', async () => {
    expect((await request(app).post(`${api}/auth/register`).send({ name: 'x', email: 'BUYER@t.test', password: 'password123' })).status).toBe(409);
  });
});

describe('bidding rules', () => {
  it('1. accepts a valid bid and updates highest bid + history', async () => {
    const id = await newAuction(seller);
    const r = await buyer.post(`${api}/auctions/${id}/bids`).send({ amountPaise: 110000 }); expect(r.status).toBe(201);
    const d = await request(app).get(`${api}/auctions/${id}`); expect(d.body.auction.currentPricePaise).toBe(110000); expect(d.body.bids).toHaveLength(1); expect(d.body.bids[0].bidder).toBe('buyer');
  });
  it('2. rejects a bid below the minimum increment', async () => {
    const id = await newAuction(seller);
    const r = await buyer.post(`${api}/auctions/${id}/bids`).send({ amountPaise: 105000 }); expect(r.status).toBe(409); expect(r.body).toMatchObject({ code: 'BID_TOO_LOW', currentPricePaise: 100000, minimumPaise: 110000 });
  });
  it('3. rejects an unauthenticated bid', async () => {
    const id = await newAuction(seller);
    expect((await request(app).post(`${api}/auctions/${id}/bids`).send({ amountPaise: 200000 })).status).toBe(401);
  });
  it('4. rejects the seller bidding on their own auction', async () => {
    const id = await newAuction(seller);
    expect((await seller.post(`${api}/auctions/${id}/bids`).send({ amountPaise: 200000 })).status).toBe(403);
  });
  it('5. rejects a bid after the deadline', async () => {
    const a = await Auction.create({ seller: sellerId, title: 'Old', category: 'Other', startingPricePaise: 100000, currentPricePaise: 100000, minIncrementPaise: 10000, endTime: new Date(Date.now() - 1000) });
    const r = await buyer.post(`${api}/auctions/${a._id}/bids`).send({ amountPaise: 200000 }); expect(r.status).toBe(409);
  });
  it('ignores client-supplied price/status fields', async () => {
    const id = await newAuction(seller);
    expect((await buyer.post(`${api}/auctions/${id}/bids`).send({ amountPaise: 110000, currentPricePaise: 1, status: 'Ended' })).status).toBe(400);
  });
  it('7. highest accepted bid is the final price and winner after closure', async () => {
    const id = await newAuction(seller);
    await buyer.post(`${api}/auctions/${id}/bids`).send({ amountPaise: 110000 }); await buyer2.post(`${api}/auctions/${id}/bids`).send({ amountPaise: 130000 });
    await Auction.updateOne({ _id: id }, { $set: { endTime: new Date(Date.now() - 1000) } }); // fast-forward past the deadline
    const a = { _id: id };
    const d = await request(app).get(`${api}/auctions/${a._id}`);
    expect(d.body.auction.status).toBe('Ended'); expect(d.body.outcome.finalPricePaise).toBe(130000); expect(d.body.outcome.winner.name).toBe('buyer2');
  });
  it('ended auction with no bids reports no winner; repeated closure is idempotent', async () => {
    const a = await Auction.create({ seller: sellerId, title: 'Nobody', category: 'Other', startingPricePaise: 100000, currentPricePaise: 100000, minIncrementPaise: 10000, endTime: new Date(Date.now() - 1000) });
    const first = await closeIfExpired(a._id); const second = await closeIfExpired(a._id);
    expect(first).not.toBeNull(); expect(second).toBeNull();
    const d = await request(app).get(`${api}/auctions/${a._id}`); expect(d.body.outcome.winner).toBeNull(); expect(d.body.outcome.message).toMatch(/no winner/i);
  });
  it('duplicate submission with the same Idempotency-Key creates one bid', async () => {
    const id = await newAuction(seller);
    const r1 = await buyer.post(`${api}/auctions/${id}/bids`).set('Idempotency-Key', 'k-1').send({ amountPaise: 110000 });
    const r2 = await buyer.post(`${api}/auctions/${id}/bids`).set('Idempotency-Key', 'k-1').send({ amountPaise: 110000 });
    expect(r1.status).toBe(201); expect(r2.status).toBe(200); expect(r2.body.replayed).toBe(true); expect(await Bid.countDocuments({ auction: id })).toBe(1);
  });
  it('concurrent equal bids (20 rounds): exactly one 201, rest 409, never 500, leader matches the stored bid', async () => {
    for (let round = 0; round < 20; round++) {
      const id = await newAuction(seller);
      const rs = await Promise.all([buyer, buyer2, buyer, buyer2, buyer, buyer2].map(a => a.post(`${api}/auctions/${id}/bids`).send({ amountPaise: 150000 })));
      expect(rs.map(r => r.status).sort()).toEqual([201, 409, 409, 409, 409, 409]);
      const bids = await Bid.find({ auction: id }); expect(bids).toHaveLength(1);
      const a = await Auction.findById(id); expect(a!.bidCount).toBe(1); expect(a!.currentPricePaise).toBe(150000); expect(String(a!.leadingBidder)).toBe(String(bids[0].bidder));
    }
  });
});

describe('listings + admin', () => {
  it('only the seller can edit, and not after bidding starts', async () => {
    const id = await newAuction(seller);
    expect((await buyer.patch(`${api}/auctions/${id}`).send({ title: 'Hijacked' })).status).toBe(403);
    expect((await seller.patch(`${api}/auctions/${id}`).send({ title: 'Renamed item' })).status).toBe(200);
    await buyer.post(`${api}/auctions/${id}/bids`).send({ amountPaise: 110000 });
    expect((await seller.patch(`${api}/auctions/${id}`).send({ title: 'Too late' })).status).toBe(409);
    expect((await seller.patch(`${api}/auctions/${id}`).send({ currentPricePaise: 1 })).status).toBe(400);
  });
  it('6. non-admins cannot reach or act on admin routes', async () => {
    expect((await request(app).get(`${api}/admin/alerts`)).status).toBe(401);
    expect((await buyer.get(`${api}/admin/alerts`)).status).toBe(403);
    expect((await buyer.patch(`${api}/admin/alerts/${new mongoose.Types.ObjectId()}`).send({ reviewStatus: 'Dismissed' })).status).toBe(403);
  });
  it('8/9. flagged auction gets an explained assessment; admin can review it, bids stay valid', async () => {
    const id = await newAuction(seller, { startingPricePaise: 100000 });
    let p = 100000; const t = Date.now();
    for (let i = 0; i < 6; i++) { p += 120000; await Bid.create({ auction: id, bidder: new mongoose.Types.ObjectId(i === 5 ? undefined : '64b000000000000000000001'), amountPaise: p, createdAt: new Date(t + i * 5000) }); }
    await Auction.updateOne({ _id: id }, { $set: { currentPricePaise: p, bidCount: 6 } });
    const { refreshAssessment } = await import('../src/services/auctions.js'); await refreshAssessment(id);
    const list = await admin.get(`${api}/admin/alerts`); const alert = list.body.alerts.find((x: any) => String(x.auction._id ?? x.auction) === id);
    expect(alert.explanation).toMatch(/not proof of fraud/); expect(alert.triggeredRules.length).toBeGreaterThan(0); expect(['Medium', 'High']).toContain(alert.riskCategory);
    const upd = await admin.patch(`${api}/admin/alerts/${alert._id}`).send({ reviewStatus: 'Dismissed', note: 'Reviewed: legitimate' });
    expect(upd.status).toBe(200); expect(upd.body.alert.reviewStatus).toBe('Dismissed');
    expect((await FraudAssessment.findById(alert._id))!.adminDecision!.note).toBe('Reviewed: legitimate'); expect(await Bid.countDocuments({ auction: id })).toBe(6);
  });
  it('stats come from real data', async () => {
    const s = await buyer.get(`${api}/stats`); expect(s.status).toBe(200); expect(s.body.totalAuctions).toBe(await Auction.countDocuments());
  });
});

describe('anti-sniping', () => {
  it('a bid in the final window extends the deadline to now + window', async () => {
    const a = await Auction.create({ seller: sellerId, title: 'Snipe target', category: 'Other', startingPricePaise: 100000, currentPricePaise: 100000, minIncrementPaise: 10000, endTime: new Date(Date.now() + 30_000) });
    const before = Date.now();
    const r = await buyer.post(`${api}/auctions/${a._id}/bids`).send({ amountPaise: 110000 });
    expect(r.status).toBe(201); expect(r.body.extendedTo).toBeTruthy();
    const end = (await Auction.findById(a._id))!.endTime.getTime();
    expect(end).toBeGreaterThanOrEqual(before + 119_000); expect(end).toBeLessThanOrEqual(Date.now() + 120_000);
  });
  it('a bid well before the deadline does not move it', async () => {
    const id = await newAuction(seller);
    const end = (await Auction.findById(id))!.endTime.getTime();
    const r = await buyer.post(`${api}/auctions/${id}/bids`).send({ amountPaise: 110000 });
    expect(r.status).toBe(201); expect(r.body.extendedTo).toBeUndefined();
    expect((await Auction.findById(id))!.endTime.getTime()).toBe(end);
  });
});

describe('cancellation', () => {
  it('only the seller can cancel, and a cancelled auction refuses bids', async () => {
    const id = await newAuction(seller);
    expect((await buyer.post(`${api}/auctions/${id}/cancel`)).status).toBe(403);
    expect((await request(app).post(`${api}/auctions/${id}/cancel`)).status).toBe(401);
    const r = await seller.post(`${api}/auctions/${id}/cancel`); expect(r.status).toBe(200); expect(r.body.auction.status).toBe('Cancelled');
    expect((await buyer.post(`${api}/auctions/${id}/bids`).send({ amountPaise: 200000 })).status).toBe(409);
    expect((await seller.post(`${api}/auctions/${id}/cancel`)).status).toBe(409);
  });
  it('cannot cancel once a bid has been accepted', async () => {
    const id = await newAuction(seller);
    await buyer.post(`${api}/auctions/${id}/bids`).send({ amountPaise: 110000 });
    expect((await seller.post(`${api}/auctions/${id}/cancel`)).status).toBe(409);
    expect((await Auction.findById(id))!.status).toBe('Active');
  });
});

describe('my activity', () => {
  it('lists my listings and the auctions I bid on, with leading/won flags', async () => {
    const { a: me } = await register('activity');
    const live = await newAuction(seller, { title: 'Live lot' }), done = await newAuction(seller, { title: 'Done lot' });
    await me.post(`${api}/auctions/${live}/bids`).send({ amountPaise: 110000 });
    await me.post(`${api}/auctions/${done}/bids`).send({ amountPaise: 110000 }); await me.post(`${api}/auctions/${done}/bids`).send({ amountPaise: 130000 });
    await Auction.updateOne({ _id: done }, { $set: { endTime: new Date(Date.now() - 1000) } });
    const mineListed = await newAuction(me, { title: 'My own lot' });
    const r = await me.get(`${api}/me/activity`); expect(r.status).toBe(200);
    expect(r.body.selling.map((x: any) => x.id)).toEqual([mineListed]);
    const b = Object.fromEntries(r.body.bidding.map((x: any) => [x.auction.id, x]));
    expect(b[live]).toMatchObject({ leading: true, won: false, myBidCount: 1, myHighestPaise: 110000 });
    expect(b[done]).toMatchObject({ leading: false, won: true, myBidCount: 2, myHighestPaise: 130000 });
    expect(b[done].auction.status).toBe('Ended');
    expect((await request(app).get(`${api}/me/activity`)).status).toBe(401);
  });
});

describe('api surface', () => {
  it('unknown API routes return JSON 404', async () => {
    const r = await request(app).get(`${api}/does-not-exist`); expect(r.status).toBe(404); expect(r.body.error).toBe('Not found.');
  });
  it('invalid ids return 400, not 500', async () => {
    expect((await request(app).get(`${api}/auctions/not-an-id`)).status).toBe(400);
  });
});
