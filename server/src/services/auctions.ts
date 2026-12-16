import { Auction, Bid, FraudAssessment } from '../models/index.js';
import { config } from '../config/index.js';
import { assess } from './detector.js';

export class HttpError extends Error { constructor(public status: number, message: string) { super(message); } }

/** Lazily and idempotently ends an auction whose deadline has passed. Safe to call repeatedly. */
export async function closeIfExpired(auctionId: unknown, now = new Date()) {
  // Step 1: atomically claim the transition Active -> Ended. Only one caller can win this.
  const claimed = await Auction.findOneAndUpdate(
    { _id: auctionId, status: 'Active', endTime: { $lte: now } },
    { $set: { status: 'Ended' } }, { returnDocument: 'after' });
  if (!claimed) return null;
  // Step 2: no bid can be accepted once status != Active, so the bid log is final. Derive the outcome from it.
  const top = await syncFromBids(auctionId);
  const closed = await Auction.findByIdAndUpdate(auctionId,
    { $set: top ? { winner: top.bidder, finalPricePaise: top.amountPaise } : { winner: null, finalPricePaise: null } }, { returnDocument: 'after' });
  await refreshAssessment(auctionId);
  return closed;
}
/** The Bid collection is the source of truth. Repairs the auction's cached price/leader/count from it. */
export async function syncFromBids(auctionId: unknown) {
  const a = await Auction.findById(auctionId); if (!a) return null;
  const top = await Bid.findOne({ auction: auctionId }).sort({ amountPaise: -1 });
  const count = await Bid.countDocuments({ auction: auctionId });
  await Auction.updateOne({ _id: auctionId }, { $set: { currentPricePaise: top ? top.amountPaise : a.startingPricePaise, leadingBidder: top ? top.bidder : null, bidCount: count } });
  return top;
}

export async function closeAllExpired(now = new Date()) {
  const ids = await Auction.find({ status: 'Active', endTime: { $lte: now } }).distinct('_id');
  for (const id of ids) await closeIfExpired(id, now);
  return ids.length;
}

export async function placeBid(opts: { auctionId: string; bidderId: string; amountPaise: number; idempotencyKey?: string; now?: Date }) {
  const { auctionId, bidderId, amountPaise, idempotencyKey } = opts;
  const now = opts.now ?? new Date();
  if (!Number.isInteger(amountPaise) || amountPaise <= 0) throw new HttpError(400, 'Bid amount must be a positive whole number of paise.');
  if (idempotencyKey) {
    const prior = await Bid.findOne({ bidder: bidderId, idempotencyKey });
    if (prior) return { bid: prior, replayed: true };
  }
  const auction = await Auction.findById(auctionId);
  if (!auction) throw new HttpError(404, 'Auction not found.');
  if (String(auction.seller) === String(bidderId)) throw new HttpError(403, 'You cannot bid on your own auction.');
  await closeIfExpired(auction._id, now);
  const fresh = await Auction.findById(auctionId);
  if (!fresh || fresh.status !== 'Active' || fresh.endTime <= now) throw new HttpError(409, 'This auction is not accepting bids.');

  // Atomic compare-and-set: succeeds only if the price we validated against is still the current state.
  const updated = await Auction.findOneAndUpdate(
    { _id: auctionId, status: 'Active', endTime: { $gt: now }, seller: { $ne: bidderId },
      currentPricePaise: { $lte: amountPaise - fresh.minIncrementPaise } },
    { $set: { currentPricePaise: amountPaise, leadingBidder: bidderId }, $inc: { bidCount: 1 } },
    { returnDocument: 'after' }
  );
  if (!updated) {
    if (idempotencyKey) { const prior = await Bid.findOne({ bidder: bidderId, idempotencyKey }); if (prior) return { bid: prior, replayed: true }; }
    const cur = await Auction.findById(auctionId);
    const min = (cur?.currentPricePaise ?? 0) + (cur?.minIncrementPaise ?? 0);
    throw new HttpError(409, `Bid too low or outdated. Minimum acceptable bid is ${min} paise.`);
  }
  let bid;
  try { bid = await Bid.create({ auction: auctionId, bidder: bidderId, amountPaise, ...(idempotencyKey ? { idempotencyKey } : {}), createdAt: now }); }
  catch (e: any) {
    if (e?.code !== 11000) throw e;
    // Lost a race (another bid already holds this price level, or this idempotency key was just used).
    await syncFromBids(auctionId);
    if (idempotencyKey) { const prior = await Bid.findOne({ bidder: bidderId, idempotencyKey }); if (prior) return { bid: prior, replayed: true }; }
    throw new HttpError(409, 'Bid outdated: another bid was accepted first. Refresh and try again.');
  }
  await syncFromBids(auctionId);
  const extendedTo = await extendIfSniped(auctionId, now);
  await refreshAssessment(auctionId);
  return { bid, replayed: false, extendedTo };
}

/**
 * Anti-sniping: a bid accepted in the last `antiSnipeWindowSec` seconds moves the deadline to now + window,
 * so other bidders always get a fair chance to respond. The filter makes it monotonic (never shortens a deadline).
 */
export async function extendIfSniped(auctionId: unknown, now = new Date(), windowSec = config.antiSnipeWindowSec) {
  if (!windowSec || windowSec <= 0) return null;
  const newEnd = new Date(now.getTime() + windowSec * 1000);
  const r = await Auction.findOneAndUpdate({ _id: auctionId, status: 'Active', endTime: { $gt: now, $lt: newEnd } },
    { $set: { endTime: newEnd } }, { returnDocument: 'after' });
  return r ? r.endTime as Date : null;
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
