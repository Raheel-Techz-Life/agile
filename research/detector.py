"""Python mirror of server/src/services/detector.ts. Equivalence is checked in test_research.py."""
from collections import Counter, defaultdict

CFG = dict(w_conc=0.4, w_rep=0.3, w_esc=0.3, repetition_window_sec=60)
clamp = lambda x: max(0.0, min(100.0, x))

def concentration(bids):
    if len(bids) < 4: return 0.0
    counts = Counter(b[0] for b in bids)
    share = sorted(counts.items(), key=lambda kv: (-kv[1], kv[0]))[0][1] / len(bids)
    return clamp((share - 0.5) / 0.5 * 100)

def repetition(bids, window=CFG["repetition_window_sec"]):
    by = defaultdict(list)
    for who, _, t in bids: by[who].append(t)
    quick = sum(1 for ts in by.values() for a, b in zip(sorted(ts), sorted(ts)[1:]) if (b - a) <= window * 1000)
    return clamp(quick / (len(bids) - 1) * 100) if len(bids) > 1 else 0.0

def escalation(bids, start):
    if len(bids) < 2: return 0.0
    return clamp((max(b[1] for b in bids) / start - 1.5) / 3.5 * 100)

def score(bids, start, cfg=CFG):
    """bids: list of (bidder, amount_paise, epoch_ms). Returns (risk, c, r, p)."""
    bids = sorted(bids, key=lambda b: b[2])
    c, r, p = concentration(bids), repetition(bids, cfg["repetition_window_sec"]), escalation(bids, start)
    return round((cfg["w_conc"] * c + cfg["w_rep"] * r + cfg["w_esc"] * p) * 10) / 10, c, r, p
