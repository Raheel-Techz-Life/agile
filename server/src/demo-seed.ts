import argon2 from 'argon2';
import { Auction, Bid, User } from './models/index.js';
import { refreshAssessment } from './services/auctions.js';

const demoPassword = 'DemoPass123!';

export async function seedDemoData() {
  const passwordHash = await argon2.hash(demoPassword, { type: argon2.argon2id });
  const people = [
    { name: 'Aarav Mehta', email: 'aarav@demo.bidshield.local' },
    { name: 'Mira Shah', email: 'mira@demo.bidshield.local' },
    { name: 'Kabir Rao', email: 'kabir@demo.bidshield.local' },
    { name: 'Nisha Kapoor', email: 'nisha@demo.bidshield.local' }
  ];
  const users = await Promise.all(people.map(person =>
    User.findOneAndUpdate({ email: person.email }, { $set: { ...person, passwordHash, role: 'user' } }, { upsert: true, returnDocument: 'after' })
  ));
  const [aarav, mira, kabir, nisha] = users;
  const now = Date.now();
  const auctionData = [
    { seller: aarav._id, title: 'Vintage Leica M6 Camera', description: 'A well-kept classic film camera for collectors and photographers.', category: 'Collectibles', startingPricePaise: 5500000, currentPricePaise: 8250000, minIncrementPaise: 100000, bidCount: 5, leadingBidder: mira._id, endTime: new Date(now + 2 * 60 * 60_000) },
    { seller: mira._id, title: 'Sony WH-1000XM5 Headphones', description: 'Wireless noise-cancelling headphones in excellent condition.', category: 'Electronics', startingPricePaise: 1800000, currentPricePaise: 2250000, minIncrementPaise: 50000, bidCount: 3, leadingBidder: kabir._id, endTime: new Date(now + 5 * 60 * 60_000) },
    { seller: kabir._id, title: 'Handwoven Indigo Saree', description: 'A beautiful handwoven indigo cotton saree from a small artisan studio.', category: 'Fashion', startingPricePaise: 320000, currentPricePaise: 510000, minIncrementPaise: 10000, bidCount: 4, leadingBidder: nisha._id, endTime: new Date(now + 26 * 60 * 60_000) },
    { seller: nisha._id, title: 'Mid-century Teak Sideboard', description: 'Solid teak sideboard with original brass handles and warm patina.', category: 'Home', startingPricePaise: 1200000, currentPricePaise: 2100000, minIncrementPaise: 50000, bidCount: 4, leadingBidder: aarav._id, endTime: new Date(now - 3 * 60 * 60_000), status: 'Ended', winner: aarav._id, finalPricePaise: 2100000 },
    { seller: aarav._id, title: 'First Edition Design Annual', description: 'A rare first edition for design and architecture readers.', category: 'Books', startingPricePaise: 750000, currentPricePaise: 750000, minIncrementPaise: 25000, bidCount: 0, endTime: new Date(now + 48 * 60 * 60_000) }
  ];
  const auctions = await Auction.insertMany(auctionData);
  const bidSets = [
    [mira, kabir, mira, nisha, mira],
    [kabir, nisha, kabir],
    [nisha, aarav, kabir, nisha],
    [aarav, mira, aarav, mira]
  ];
  const amounts = [
    [6000000, 6500000, 7000000, 7600000, 8250000],
    [1850000, 1950000, 2100000],
    [330000, 380000, 450000, 510000],
    [1300000, 1550000, 1800000, 2100000]
  ];
  for (let i = 0; i < bidSets.length; i++) {
    const auction = auctions[i];
    await Bid.insertMany(bidSets[i].map((bidder, index) => ({
      auction: auction._id, bidder: bidder._id, amountPaise: amounts[i][index],
      idempotencyKey: `demo-${auction._id}-${index}`, createdAt: new Date(now - (bidSets[i].length - index) * 45_000)
    })));
    await refreshAssessment(auction._id);
  }
  console.log(`Demo data ready: ${auctions.length} auctions, ${people.length} demo bidders. Password: ${demoPassword}`);
}
