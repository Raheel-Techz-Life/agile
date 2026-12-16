import { describe, it, expect } from 'vitest';
import { assess } from '../src/services/detector.js';
import { config } from '../src/config/index.js';

const T0 = 1_700_000_000_000;
describe('detector', () => {
  it('scores a clean auction Low with no triggered rules', () => {
    const bids = [['a', 1], ['b', 2], ['c', 3], ['a', 4], ['b', 5], ['c', 6]].map(([w, i]) => ({ bidder: String(w), amountPaise: 100000 + Number(i) * 10000, at: T0 + Number(i) * 3_600_000 }));
    const r = assess(bids, 100000, config.risk);
    expect(r.riskCategory).toBe('Low'); expect(r.triggeredRules).toEqual([]);
  });
  it('flags a concentrated, rapid, escalating auction High with an explanation', () => {
    const bids = Array.from({ length: 10 }, (_, i) => ({ bidder: i === 9 ? 'z' : 'a', amountPaise: 100000 * (1 + i), at: T0 + i * 10_000 }));
    const r = assess(bids, 100000, config.risk);
    expect(r.riskScore).toBeGreaterThanOrEqual(70); expect(r.riskCategory).toBe('High');
    expect(r.triggeredRules).toEqual(['BID_CONCENTRATION', 'REPETITIVE_BIDDING', 'PRICE_ESCALATION']);
    expect(r.explanation).toMatch(/not proof of fraud/); expect(r.explanation).toMatch(/90%/);
  });
  it('uses the configured weights and thresholds', () => {
    const bids = Array.from({ length: 6 }, (_, i) => ({ bidder: 'a', amountPaise: 100000 + i * 1000, at: T0 + i * 3_600_000 }));
    const lenient = assess(bids, 100000, { ...config.risk, thresholds: { medium: 5, high: 10 } });
    const strict = assess(bids, 100000, config.risk);
    expect(lenient.riskScore).toBe(strict.riskScore); expect(lenient.riskCategory).not.toBe(strict.riskCategory);
  });
});
