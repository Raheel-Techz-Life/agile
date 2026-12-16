// Pure, framework-free scoring. No DB, no HTTP. Mirrored in research/detector.py.
export interface BidPoint { bidder: string; amountPaise: number; at: number } // at = epoch ms
export interface DetectorConfig {
  weights: { concentration: number; repetition: number; escalation: number };
  thresholds: { medium: number; high: number };
  repetitionWindowSec: number;
  version: string;
}
export interface Assessment {
  riskScore: number; riskCategory: 'Low' | 'Medium' | 'High';
  signals: { concentration: number; repetition: number; escalation: number };
  triggeredRules: string[]; explanation: string; detectorVersion: string;
}
const clamp = (x: number) => Math.max(0, Math.min(100, x));

export function concentrationSignal(bids: BidPoint[]) {
  if (bids.length < 4) return { score: 0, share: 0, who: '' };
  const counts = new Map<string, number>();
  for (const b of bids) counts.set(b.bidder, (counts.get(b.bidder) ?? 0) + 1);
  const [who, n] = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0];
  const share = n / bids.length;
  return { score: clamp(((share - 0.5) / 0.5) * 100), share, who }; // 50% share -> 0, 100% -> 100
}
export function repetitionSignal(bids: BidPoint[], windowSec: number) {
  const byBidder = new Map<string, number[]>();
  for (const b of bids) byBidder.set(b.bidder, [...(byBidder.get(b.bidder) ?? []), b.at]);
  let quick = 0;
  for (const ts of byBidder.values()) {
    ts.sort((a, b) => a - b);
    for (let i = 1; i < ts.length; i++) if ((ts[i] - ts[i - 1]) / 1000 <= windowSec) quick++;
  }
  const ratio = bids.length > 1 ? quick / (bids.length - 1) : 0;
  return { score: clamp(ratio * 100), quick };
}
export function escalationSignal(bids: BidPoint[], startingPaise: number) {
  if (bids.length < 2) return { score: 0, multiple: 1 };
  const multiple = Math.max(...bids.map(b => b.amountPaise)) / startingPaise;
  return { score: clamp(((multiple - 1.5) / 3.5) * 100), multiple }; // 1.5x -> 0, 5x -> 100
}
export function assess(bids: BidPoint[], startingPaise: number, cfg: DetectorConfig): Assessment {
  const sorted = [...bids].sort((a, b) => a.at - b.at);
  const c = concentrationSignal(sorted), r = repetitionSignal(sorted, cfg.repetitionWindowSec), p = escalationSignal(sorted, startingPaise);
  const riskScore = Math.round((cfg.weights.concentration * c.score + cfg.weights.repetition * r.score + cfg.weights.escalation * p.score) * 10) / 10;
  const riskCategory = riskScore >= cfg.thresholds.high ? 'High' : riskScore >= cfg.thresholds.medium ? 'Medium' : 'Low';
  const triggeredRules: string[] = [], parts: string[] = [];
  if (c.score >= 40) { triggeredRules.push('BID_CONCENTRATION'); parts.push(`one bidder submitted ${Math.round(c.share * 100)}% of ${sorted.length} accepted bids`); }
  if (r.score >= 40) { triggeredRules.push('REPETITIVE_BIDDING'); parts.push(`${r.quick} repeat bid(s) by the same bidder within ${cfg.repetitionWindowSec}s`); }
  if (p.score >= 40) { triggeredRules.push('PRICE_ESCALATION'); parts.push(`price reached ${p.multiple.toFixed(1)}x the starting price`); }
  const explanation = triggeredRules.length
    ? `${riskCategory} risk: ${parts.join('; ')}. This is a warning for review, not proof of fraud.`
    : `${riskCategory} risk: no rule exceeded its trigger level.`;
  return { riskScore, riskCategory, signals: { concentration: c.score, repetition: r.score, escalation: p.score }, triggeredRules, explanation, detectorVersion: cfg.version };
}
