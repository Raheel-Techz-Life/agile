import { Router, Response } from 'express';
import { z } from 'zod';
import argon2 from 'argon2';
import jwt from 'jsonwebtoken';
import rateLimit from 'express-rate-limit';
import { isValidObjectId, Types } from 'mongoose';
import { config } from '../config/index.js';
import { User, Auction, Bid, FraudAssessment } from '../models/index.js';
import { attachUser, requireAuth, requireAdmin, AuthedRequest } from '../middleware/auth.js';
import { placeBid, closeIfExpired, closeAllExpired, cancelAuction, HttpError } from '../services/auctions.js';
import { publish, stream, viewerCount } from '../services/events.js';

export const router = Router();
router.use(attachUser);
const authLimiter = rateLimit({ windowMs: 15 * 60_000, limit: Number(process.env.AUTH_RATE_LIMIT ?? 20), standardHeaders: true, legacyHeaders: false, message: { error: 'Too many attempts. Try again later.' } });
// Per-user cap on bid attempts: stops scripts hammering an auction while leaving plenty of room for a real bidding war.
const bidLimiter = rateLimit({ windowMs: 60_000, limit: Number(process.env.BID_RATE_LIMIT ?? 30), standardHeaders: true, legacyHeaders: false,
  keyGenerator: (req: AuthedRequest) => req.user!.id, message: { error: 'You are bidding too fast. Wait a few seconds and try again.', code: 'RATE_LIMITED' } });
const CATEGORIES = ['Electronics', 'Fashion', 'Home', 'Books', 'Collectibles', 'Vehicles', 'Other'] as const;
const oid = (id: string) => { if (!isValidObjectId(id)) throw new HttpError(400, 'Invalid id.'); return id; };
const publicUser = (u: any) => ({ id: String(u._id), name: u.name, role: u.role });
const cookieOpts = () => ({ httpOnly: true, sameSite: 'lax' as const, secure: config.env === 'production', path: '/' });
const setCookie = (res: Response, id: string) =>
  res.cookie('token', jwt.sign({ sub: id }, config.jwtSecret, { expiresIn: '12h' }), { ...cookieOpts(), maxAge: 12 * 3600_000 });

// ---- auth
router.post('/auth/register', authLimiter, async (req, res) => {
  const b = z.object({ name: z.string().min(1).max(80), email: z.string().email(), password: z.string().min(8).max(128) }).strict().parse(req.body);
  if (await User.exists({ email: b.email.toLowerCase() })) throw new HttpError(409, 'Email already registered.');
  const u = await User.create({ name: b.name, email: b.email, passwordHash: await argon2.hash(b.password, { type: argon2.argon2id }), role: 'user' });
  setCookie(res, String(u._id)); res.status(201).json({ user: publicUser(u) });
});
router.post('/auth/login', authLimiter, async (req, res) => {
  const b = z.object({ email: z.string().email(), password: z.string().min(1) }).strict().parse(req.body);
  const u = await User.findOne({ email: b.email.toLowerCase() }).select('+passwordHash');
  if (!u || !(await argon2.verify(u.passwordHash, b.password))) throw new HttpError(401, 'Invalid email or password.');
  setCookie(res, String(u._id)); res.json({ user: publicUser(u) });
});
router.post('/auth/logout', (_req, res) => { res.clearCookie('token', cookieOpts()); res.json({ ok: true }); }); // options must match or browsers keep the cookie
router.get('/auth/me', (req: AuthedRequest, res) => res.json({ user: req.user ?? null }));

// ---- auctions
const shape = (a: any) => ({ id: String(a._id), seller: a.seller?._id ? { id: String(a.seller._id), name: a.seller.name } : { id: String(a.seller) },
  title: a.title, description: a.description, category: a.category, startingPricePaise: a.startingPricePaise, currentPricePaise: a.currentPricePaise,
  minIncrementPaise: a.minIncrementPaise, bidCount: a.bidCount, leadingBidderId: a.leadingBidder ? String(a.leadingBidder._id ?? a.leadingBidder) : null, startTime: a.startTime, endTime: a.endTime, status: a.status,
  winner: a.winner?._id ? { id: String(a.winner._id), name: a.winner.name } : null, finalPricePaise: a.finalPricePaise });

router.get('/auctions', async (req, res) => {
  await closeAllExpired();
  const q = z.object({ category: z.enum(CATEGORIES).optional(), status: z.enum(['Active', 'Ended', 'Cancelled']).optional(), search: z.string().max(80).optional() }).parse(req.query);
  const f: Record<string, unknown> = {};
  if (q.category) f.category = q.category; if (q.status) f.status = q.status;
  if (q.search) f.title = { $regex: q.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' };
  const list = await Auction.find(f).sort({ createdAt: -1 }).limit(100).populate('seller', 'name').populate('winner', 'name');
  res.json({ auctions: list.map(shape) });
});
router.post('/auctions', requireAuth, async (req: AuthedRequest, res) => {
  const b = z.object({ title: z.string().min(3).max(140), description: z.string().max(4000).default(''), category: z.enum(CATEGORIES),
    startingPricePaise: z.number().int().min(100), minIncrementPaise: z.number().int().min(1).optional(), endTime: z.coerce.date() }).strict().parse(req.body);
  if (b.endTime.getTime() <= Date.now() + 60_000) throw new HttpError(400, 'End time must be at least one minute in the future.');
  const a = await Auction.create({ seller: req.user!.id, title: b.title, description: b.description, category: b.category, startingPricePaise: b.startingPricePaise,
    currentPricePaise: b.startingPricePaise, minIncrementPaise: b.minIncrementPaise ?? config.minIncrementPaise, endTime: b.endTime });
  res.status(201).json({ auction: shape(a) });
});
router.get('/auctions/:id', async (req, res) => {
  await closeIfExpired(oid(String(req.params.id)));
  const a = await Auction.findById(String(req.params.id)).populate('seller', 'name').populate('winner', 'name');
  if (!a) throw new HttpError(404, 'Auction not found.');
  const bids = await Bid.find({ auction: a._id }).sort({ createdAt: -1 }).limit(200).populate('bidder', 'name');
  res.json({ auction: shape(a), viewers: viewerCount(String(a._id)), serverTime: new Date(),
    bids: bids.map((x: any) => ({ id: String(x._id), bidder: x.bidder?.name ?? 'Unknown', bidderId: String(x.bidder?._id ?? x.bidder), amountPaise: x.amountPaise, at: x.createdAt })),
    outcome: a.status === 'Ended' ? (a.bidCount > 0 ? { winner: shape(a).winner, finalPricePaise: a.finalPricePaise } : { winner: null, message: 'No bids were placed; no winner determined.' }) : null });
});
router.patch('/auctions/:id', requireAuth, async (req: AuthedRequest, res) => {
  const b = z.object({ title: z.string().min(3).max(140).optional(), description: z.string().max(4000).optional() }).strict().parse(req.body);
  const a = await Auction.findById(oid(String(req.params.id)));
  if (!a) throw new HttpError(404, 'Auction not found.');
  if (String(a.seller) !== req.user!.id) throw new HttpError(403, 'Only the seller can edit this auction.');
  if (a.bidCount > 0 || a.status !== 'Active') throw new HttpError(409, 'Auction can no longer be edited.');
  Object.assign(a, b); await a.save();
  publish({ type: 'updated', auctionId: String(a._id), title: a.title, description: a.description });
  res.json({ auction: shape(a) });
});
router.post('/auctions/:id/bids', requireAuth, bidLimiter, async (req: AuthedRequest, res) => {
  const b = z.object({ amountPaise: z.number().int().positive() }).strict().parse(req.body); // status/price from client are rejected by .strict()
  const key = req.header('Idempotency-Key')?.slice(0, 100);
  const r = await placeBid({ auctionId: oid(String(req.params.id)), bidderId: req.user!.id, bidderName: req.user!.name, amountPaise: b.amountPaise, idempotencyKey: key });
  res.status(r.replayed ? 200 : 201).json({ bid: { id: String(r.bid._id), amountPaise: r.bid.amountPaise, at: r.bid.createdAt }, replayed: r.replayed,
    ...('extendedTo' in r && r.extendedTo ? { extendedTo: r.extendedTo } : {}) });
});
// ---- live updates (Server-Sent Events)
router.get('/auctions/:id/events', async (req, res) => {
  const id = oid(String(req.params.id));
  if (!(await Auction.exists({ _id: id }))) throw new HttpError(404, 'Auction not found.');
  stream(res, fn => res.on('close', fn), id);
});
router.get('/events', (req, res) => { stream(res, fn => res.on('close', fn)); });

router.post('/auctions/:id/cancel', requireAuth, async (req: AuthedRequest, res) => {
  const a = await cancelAuction(oid(String(req.params.id)), req.user!.id);
  res.json({ auction: shape(a) });
});

// ---- the signed-in user's own activity
router.get('/me/activity', requireAuth, async (req: AuthedRequest, res) => {
  await closeAllExpired();
  const me = new Types.ObjectId(req.user!.id);
  const selling = await Auction.find({ seller: me }).sort({ createdAt: -1 }).limit(100).populate('seller', 'name').populate('winner', 'name');
  const mine = await Bid.aggregate([{ $match: { bidder: me } }, { $group: { _id: '$auction', myHighestPaise: { $max: '$amountPaise' }, myBidCount: { $sum: 1 }, lastBidAt: { $max: '$createdAt' } } },
    { $sort: { lastBidAt: -1 } }, { $limit: 100 }]);
  const byId = new Map((await Auction.find({ _id: { $in: mine.map(m => m._id) } }).populate('seller', 'name').populate('winner', 'name')).map((a: any) => [String(a._id), a]));
  const bidding = mine.filter(m => byId.has(String(m._id))).map(m => {
    const a: any = byId.get(String(m._id));
    return { auction: shape(a), myHighestPaise: m.myHighestPaise, myBidCount: m.myBidCount, lastBidAt: m.lastBidAt,
      leading: a.status === 'Active' && String(a.leadingBidder) === req.user!.id, won: a.status === 'Ended' && String(a.winner?._id ?? a.winner) === req.user!.id };
  });
  res.json({ selling: selling.map(shape), bidding });
});

// ---- dashboard + admin
router.get('/stats', requireAuth, async (_req, res) => {
  await closeAllExpired();
  const [total, active, ended, bids, flagged] = await Promise.all([Auction.countDocuments(), Auction.countDocuments({ status: 'Active' }), Auction.countDocuments({ status: 'Ended' }),
    Bid.countDocuments(), FraudAssessment.countDocuments({ riskCategory: { $in: ['Medium', 'High'] } })]);
  res.json({ totalAuctions: total, activeAuctions: active, endedAuctions: ended, totalAcceptedBids: bids, flaggedAuctions: flagged });
});
router.get('/admin/alerts', requireAdmin, async (_req, res) => {
  const list = await FraudAssessment.find({ riskCategory: { $in: ['Medium', 'High'] } }).sort({ riskScore: -1 }).limit(200).populate('auction', 'title status');
  res.json({ alerts: list });
});
router.patch('/admin/alerts/:id', requireAdmin, async (req: AuthedRequest, res) => {
  const b = z.object({ reviewStatus: z.enum(['Under Review', 'Dismissed', 'Action Required']), note: z.string().max(1000).default('') }).strict().parse(req.body);
  const r = await FraudAssessment.findByIdAndUpdate(oid(String(req.params.id)), { $set: { reviewStatus: b.reviewStatus, adminDecision: { reviewer: req.user!.id, note: b.note, at: new Date() } } }, { returnDocument: 'after' });
  if (!r) throw new HttpError(404, 'Alert not found.');
  res.json({ alert: r }); // no automatic ban / bid invalidation by design
});
