// Browser copy of server/src/services/detector.ts (same formula and default limits), used only in demo mode.
export interface BidPoint { bidder: string; amountPaise: number; at: number }
const clamp = (x: number) => Math.max(0, Math.min(100, x));

export function assess(input: BidPoint[], startingPaise: number) {
  const bids = [...input].sort((a, b) => a.at - b.at), n = bids.length;
  const by = new Map<string, number[]>();
  for (const b of bids) by.set(b.bidder, [...(by.get(b.bidder) ?? []), b.at]);
  const share = n ? Math.max(...[...by.values()].map(t => t.length)) / n : 0;
  let quick = 0;
  for (const ts of by.values()) for (let i = 1; i < ts.length; i++) if (ts[i] - ts[i - 1] <= 60_000) quick++;
  const multiple = n > 1 ? Math.max(...bids.map(b => b.amountPaise)) / startingPaise : 1;
  const signals = {
    concentration: n < 4 ? 0 : clamp(((share - 0.5) / 0.5) * 100),
    repetition: n > 1 ? clamp((quick / (n - 1)) * 100) : 0,
    escalation: n < 2 ? 0 : clamp(((multiple - 1.5) / 3.5) * 100)
  };
  const riskScore = Math.round((0.4 * signals.concentration + 0.3 * signals.repetition + 0.3 * signals.escalation) * 10) / 10;
  const riskCategory = riskScore >= 70 ? 'High' : riskScore >= 40 ? 'Medium' : 'Low';
  const triggeredRules: string[] = [], parts: string[] = [];
  if (signals.concentration >= 40) { triggeredRules.push('BID_CONCENTRATION'); parts.push(`one bidder submitted ${Math.round(share * 100)}% of ${n} accepted bids`); }
  if (signals.repetition >= 40) { triggeredRules.push('REPETITIVE_BIDDING'); parts.push(`${quick} repeat bid(s) by the same bidder within 60s`); }
  if (signals.escalation >= 40) { triggeredRules.push('PRICE_ESCALATION'); parts.push(`price reached ${multiple.toFixed(1)}x the starting price`); }
  const explanation = parts.length ? `${riskCategory} risk: ${parts.join('; ')}. This is a warning for review, not proof of fraud.` : `${riskCategory} risk: no rule exceeded its trigger level.`;
  return { riskScore, riskCategory, signals, triggeredRules, explanation };
}
