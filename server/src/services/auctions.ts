import { Types } from 'mongoose';
import { Auction, Bid, FraudAssessment, User } from '../models/index.js';
import { publish } from './events.js';
import { config } from '../config/index.js';
import { assess } from './detector.js';

export class HttpError extends Error {
  constructor(public status: number, message: string, public extra?: Record<string, unknown>) { super(message); }
}

const iso = (d: Date) => d.toISOString();

/**
 * Lazily and idempotently ends an auction whose deadline has passed. Safe to call repeatedly and concurrently.
 * The outcome comes from the claimed document itself: price, leader and count are only ever changed together by the
 * atomic bid compare-and-set, so the snapshot taken at the moment of claiming is exactly the final state.
 */
export async function closeIfExpired(auctionId: unknown, now = new Date()) {
  const claimed = await Auction.findOneAndUpdate(
    { _id: auctionId, status: 'Active', endTime: { $lte: now } },
    { $set: { status: 'Ended' } }, { returnDocument: 'after' });
  if (!claimed) return null; // someone else closed it, or it isn't due
  const hasWinner = claimed.bidCount > 0 && claimed.leadingBidder;
  const closed = await Auction.findByIdAndUpdate(auctionId,
    { $set: hasWinner ? { winner: claimed.leadingBidder, finalPricePaise: claimed.currentPricePaise } : { winner: null, finalPricePaise: null } },
    { returnDocument: 'after' }).populate('winner', 'name');
  await refreshAssessment(auctionId);
  const w: any = closed?.winner;
  publish({ type: 'ended', auctionId: String(auctionId), winner: w ? { id: String(w._id), name: w.name } : null, finalPricePaise: closed?.finalPricePaise ?? null });
  return closed;
}

export async function closeAllExpired(now = new Date()) {
  const ids = await Auction.find({ status: 'Active', endTime: { $lte: now } }).distinct('_id');
  for (const id of ids) await closeIfExpired(id, now);
  return ids.length;
}

const priceInfo = (a: { currentPricePaise: number; minIncrementPaise: number }) =>
  ({ currentPricePaise: a.currentPricePaise, minimumPaise: a.currentPricePaise + a.minIncrementPaise });

/**
 * Places a bid. Correct under any number of simultaneous bidders:
 *  - one atomic compare-and-set on the auction document checks status, deadline, seller and price, and in the same
 *    write moves the price, leader, bid count and (anti-sniping) the deadline. Two bids can never both pass it at
 *    overlapping prices, and a closing sweep can never slip in between a late bid and its extension.
 *  - the unique (auction, amount) and (bidder, idempotencyKey) indexes are a second line of defence.
 * A losing bid gets 409 with the live price, so the client can show it and offer the new minimum.
 */
export async function placeBid(opts: { auctionId: string; bidderId: string; bidderName?: string; amountPaise: number; idempotencyKey?: string; now?: Date }) {
  const { auctionId, bidderId, amountPaise, idempotencyKey } = opts;
  const now = opts.now ?? new Date();
  if (!Number.isInteger(amountPaise) || amountPaise <= 0) throw new HttpError(400, 'Bid amount must be a positive whole number of paise.');
  if (idempotencyKey) {
    const prior = await Bid.findOne({ bidder: bidderId, idempotencyKey });
    if (prior) return { bid: prior, replayed: true as const };
  }
  const auction = await Auction.findById(auctionId);
  if (!auction) throw new HttpError(404, 'Auction not found.');
  if (String(auction.seller) === String(bidderId)) throw new HttpError(403, 'You cannot bid on your own auction.');
  await closeIfExpired(auction._id, now);
  const fresh = await Auction.findById(auctionId);
  if (!fresh || fresh.status !== 'Active' || fresh.endTime <= now) throw new HttpError(409, 'This auction is not accepting bids.', { code: 'AUCTION_CLOSED', status: fresh?.status });
  if (amountPaise < fresh.currentPricePaise + fresh.minIncrementPaise)
    throw new HttpError(409, 'Your bid is below the minimum.', { code: 'BID_TOO_LOW', ...priceInfo(fresh) });

  const windowMs = Math.max(0, config.antiSnipeWindowSec) * 1000;
  const newEnd = new Date(now.getTime() + windowMs);
  const updated = await Auction.findOneAndUpdate(
    { _id: auctionId, status: 'Active', endTime: { $gt: now }, seller: { $ne: bidderId },
      currentPricePaise: { $lte: amountPaise - fresh.minIncrementPaise } },
    [{ $set: { currentPricePaise: amountPaise, leadingBidder: new Types.ObjectId(bidderId), bidCount: { $add: ['$bidCount', 1] },
      endTime: windowMs ? { $max: ['$endTime', newEnd] } : '$endTime' } }],
    { returnDocument: 'after', updatePipeline: true }
  );
  if (!updated) {
    if (idempotencyKey) { const prior = await Bid.findOne({ bidder: bidderId, idempotencyKey }); if (prior) return { bid: prior, replayed: true as const }; }
    const cur = await Auction.findById(auctionId);
    if (!cur || cur.status !== 'Active' || cur.endTime <= now) throw new HttpError(409, 'This auction just stopped accepting bids.', { code: 'AUCTION_CLOSED', status: cur?.status });
    throw new HttpError(409, 'Someone else bid first.', { code: 'OUTBID', ...priceInfo(cur) });
  }
  let bid;
  try { bid = await Bid.create({ auction: auctionId, bidder: bidderId, amountPaise, ...(idempotencyKey ? { idempotencyKey } : {}), createdAt: now }); }
  catch (e: any) {
    if (e?.code !== 11000) throw e;
    // The same Idempotency-Key was used concurrently for two different amounts. Undo our half of the write:
    // restore the previous leader only if nobody has outbid the phantom level in the meantime.
    await Auction.updateOne({ _id: auctionId }, { $inc: { bidCount: -1 } });
    const top = await Bid.findOne({ auction: auctionId }).sort({ amountPaise: -1 });
    await Auction.updateOne({ _id: auctionId, currentPricePaise: amountPaise, leadingBidder: bidderId },
      { $set: { currentPricePaise: top ? top.amountPaise : fresh.startingPricePaise, leadingBidder: top ? top.bidder : null } });
    if (idempotencyKey) { const prior = await Bid.findOne({ bidder: bidderId, idempotencyKey }); if (prior) return { bid: prior, replayed: true as const }; }
    throw new HttpError(409, 'Duplicate bid.', { code: 'DUPLICATE' });
  }
  const extended = windowMs > 0 && updated.endTime.getTime() === newEnd.getTime() && newEnd > fresh.endTime;
  const bidderName = opts.bidderName ?? (await User.findById(bidderId, 'name'))?.name ?? 'Unknown';
  publish({ type: 'bid', auctionId: String(auctionId), bid: { id: String(bid._id), bidder: bidderName, bidderId: String(bidderId), amountPaise, at: iso(bid.createdAt) },
    currentPricePaise: updated.currentPricePaise, bidCount: updated.bidCount, leadingBidderId: updated.leadingBidder ? String(updated.leadingBidder) : null,
    endTime: iso(updated.endTime), minimumNextPaise: updated.currentPricePaise + updated.minIncrementPaise, extended });
  await refreshAssessment(auctionId);
  return { bid, replayed: false as const, extendedTo: extended ? updated.endTime as Date : null };
}

/** Seller-initiated cancellation. Only allowed while Active and before any bid is accepted. */
export async function cancelAuction(auctionId: string, sellerId: string, now = new Date()) {
  const a = await Auction.findById(auctionId);
  if (!a) throw new HttpError(404, 'Auction not found.');
  if (String(a.seller) !== String(sellerId)) throw new HttpError(403, 'Only the seller can cancel this auction.');
  await closeIfExpired(a._id, now);
  // Atomic: a bid that lands concurrently bumps bidCount, so this filter fails and the cancel is refused.
  const r = await Auction.findOneAndUpdate({ _id: auctionId, status: 'Active', bidCount: 0, endTime: { $gt: now } },
    { $set: { status: 'Cancelled' } }, { returnDocument: 'after' });
  if (!r) throw new HttpError(409, 'Only an active auction with no bids can be cancelled.');
  publish({ type: 'cancelled', auctionId: String(auctionId) });
  return r;
}

export async function refreshAssessment(auctionId: unknown) {
  const a = await Auction.findById(auctionId);
  if (!a) return null;
  const bids = await Bid.find({ auction: auctionId }).sort({ createdAt: 1 });
  const result = assess(bids.map(b => ({ bidder: String(b.bidder), amountPaise: b.amountPaise, at: b.createdAt.getTime() })), a.startingPricePaise, config.risk);
  // Review fields are never touched by a refresh; only the score fields are replaced.
  return FraudAssessment.findOneAndUpdate({ auction: auctionId }, { $set: { ...result, assessedAt: new Date() }, $setOnInsert: { reviewStatus: 'Pending' } }, { upsert: true, returnDocument: 'after' });
}
