// Sample data for demo mode. People and lots are made up; times are relative to when the data is created.
export interface DemoUser { id: string; name: string; email: string; role: 'user' | 'admin' }
export interface DemoLot {
  id: string; sellerId: string; title: string; description: string; category: string; startingPricePaise: number; currentPricePaise: number;
  minIncrementPaise: number; bidCount: number; leadingBidderId: string | null; createdAt: number; endTime: number;
  status: 'Active' | 'Ended' | 'Cancelled'; winnerId: string | null; finalPricePaise: number | null;
  ceilingPaise: number; // simulated bidders never go above this, so a visitor can win
}
export interface DemoBid { id: string; lotId: string; bidderId: string; amountPaise: number; at: number; key: string }

export const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), b => b.toString(16).padStart(2, '0')).join('');
const uid = (n: number) => n.toString(16).padStart(24, '0');
const MIN = 60_000, HOUR = 60 * MIN;

export const USERS: DemoUser[] = [
  { id: uid(1), name: 'Mira Shah', email: 'mira@demo.bidshield.local', role: 'user' },
  { id: uid(2), name: 'Kabir Rao', email: 'kabir@demo.bidshield.local', role: 'user' },
  { id: uid(3), name: 'House Admin', email: 'admin@demo.bidshield.local', role: 'admin' },
  ...['Aarav Mehta', 'Nisha Kapoor', 'Rohan Deshpande', 'Ananya Iyer', 'Vikram Patil', 'Sneha Kulkarni', 'Farhan Qureshi', 'Priya Nair', 'Arjun Hegde', 'Leena Fernandes']
    .map((name, i) => ({ id: uid(10 + i), name, email: `${name.split(' ')[0].toLowerCase()}@demo.bidshield.local`, role: 'user' as const }))
];
/** Accounts a visitor can sign in as; everyone else is a simulated bidder. */
export const PERSONAS = USERS.slice(0, 3);
export const RIVALS = USERS.slice(3);
const [mira, kabir] = USERS, [aarav, nisha, rohan, ananya, vikram, sneha, farhan, priya, arjun, leena] = RIVALS;

type Row = [title: string, category: string, seller: DemoUser, startRs: number, stepRs: number, endsIn: number, bidders: DemoUser[], essay: string];
const OPEN: Row[] = [
  ['Seiko 5 Automatic, 1970s', 'Collectibles', leena, 6500, 250, 6 * MIN, [rohan, mira, sneha, rohan, vikram], 'Steel case with the original day-date dial. Serviced last year and keeps good time. Light scratches on the crystal; replacement strap.'],
  ['Vintage Leica M6 Camera', 'Collectibles', aarav, 55000, 1000, 42 * MIN, [mira, priya, arjun, mira, nisha, priya], 'Black chrome body, working meter, clean viewfinder. A small brassing mark near the film advance. Lens not included.'],
  ['Sony WH-1000XM5 Headphones', 'Electronics', mira, 14000, 500, 2.4 * HOUR, [kabir, farhan, ananya, kabir], 'Eight months old, with the case, cable and bill. Noise cancelling works perfectly. Left ear cushion has slight wear.'],
  ['Royal Enfield Classic 350, 2019', 'Vehicles', vikram, 95000, 2000, 5.5 * HOUR, [rohan, arjun, farhan, rohan, aarav, arjun, rohan], 'Single owner, 21,400 km, Hubballi registration. Serviced in October, new rear tyre. Insurance valid until August.'],
  ['Handwoven Ilkal Silk Saree', 'Fashion', sneha, 4200, 200, 8 * HOUR, [priya, ananya, mira, leena], 'Deep maroon with a traditional tope teni pallu. Woven by a family workshop in Ilkal. Unworn, with blouse piece.'],
  ['MacBook Air M2, 256 GB', 'Electronics', farhan, 52000, 1000, 11 * HOUR, [ananya, vikram, kabir, nisha, vikram], 'Midnight, 8 GB memory, 94 battery cycles. No dents. Comes with the original charger and box.'],
  ['Rosewood Writing Desk', 'Home', nisha, 18000, 500, 20 * HOUR, [leena, arjun, sneha], 'Two drawers with brass pulls and a leather inset top. Restored finish. Buyer arranges pickup from Dharwad.'],
  ['First Edition Design Annual', 'Books', aarav, 7500, 250, 27 * HOUR, [], 'Hardback with dust jacket. Clean pages, previous owner\'s name on the front endpaper.'],
  ['Yamaha F310 Acoustic Guitar', 'Other', arjun, 5000, 200, 31 * HOUR, [kabir, priya, kabir], 'Warm sound and low action. New strings fitted. Comes with a padded bag and capo.'],
  ['Brass Nataraja, 14 inch', 'Home', priya, 9000, 300, 38 * HOUR, [vikram, leena, nisha, vikram], 'Hand-finished lost-wax casting from Swamimalai, about 6 kg. Even patina, no repairs.'],
  ['Signed Cricket Bat', 'Collectibles', rohan, 12000, 500, 49 * HOUR, [farhan, aarav], 'Full-size English willow, signed by a state team squad in 2018. Displayed indoors, never used.'],
  ['Hercules Roadeo Mountain Bike', 'Vehicles', kabir, 6000, 200, 62 * HOUR, [sneha], '21 gears with front suspension and disc brakes. Ridden for one season. New chain and brake pads.']
];
const DONE: Row[] = [
  ['Mid-century Teak Sideboard', 'Home', nisha, 12000, 500, -3 * HOUR, [aarav, mira, aarav, rohan, aarav], 'Solid teak with original brass handles and a warm patina.'],
  ['Canon EF 50mm f/1.8 Lens', 'Electronics', farhan, 4500, 200, -9 * HOUR, [kabir, mira, ananya, mira], 'Clear glass, smooth focus ring. Includes both caps.'],
  ['Omega Constellation Dial Clock', 'Collectibles', leena, 8000, 400, -26 * HOUR, [], 'Wall clock from a closed watch shop. Needs a new movement.']
];
// One bidder raising again and again, seconds apart: the pattern the detector is meant to notice.
const ODD: Row = ['Gold-plated Fountain Pen Set', 'Collectibles', vikram, 3000, 200, 15 * HOUR, [farhan, farhan, farhan, sneha, farhan, farhan, farhan, farhan], 'Boxed pair with converter. Light plating wear on one clip.'];

function build([title, category, seller, startRs, stepRs, endsIn, bidders, description]: Row, now: number, odd = false) {
  const id = newId(), start = startRs * 100, step = stepRs * 100, end = now + endsIn;
  const last = Math.min(now - 2 * MIN, end - 4 * MIN), gap = odd ? 22_000 : 19 * MIN;
  let price = start;
  const bids: DemoBid[] = bidders.map((b, i) => {
    price += step * (odd ? 5 : 1 + ((i * 2 + title.length) % 4));
    return { id: newId(), lotId: id, bidderId: b.id, amountPaise: price, at: last - (bidders.length - 1 - i) * gap - ((i * 7919) % 50) * (odd ? 40 : 1000), key: newId() };
  });
  const lead = bids.length ? bidders[bidders.length - 1].id : null, ended = endsIn <= 0;
  const lot: DemoLot = { id, sellerId: seller.id, title, description, category, startingPricePaise: start, currentPricePaise: price, minIncrementPaise: step, bidCount: bids.length,
    leadingBidderId: lead, createdAt: (bids[0]?.at ?? last) - 3 * HOUR, endTime: end, status: ended ? 'Ended' : 'Active', winnerId: ended ? lead : null, finalPricePaise: ended && lead ? price : null,
    ceilingPaise: price + step * (6 + (title.length % 7)) };
  return { lot, bids };
}
/** `full` adds closed lots too; without it only fresh open lots are made (used when the old ones have all closed). */
export function seedLots(now = Date.now(), full = true) {
  const all = [...OPEN.map(r => build(r, now)), build(ODD, now, true), ...(full ? DONE.map(r => build(r, now)) : [])];
  return { lots: all.map(x => x.lot), bids: all.flatMap(x => x.bids) };
}
