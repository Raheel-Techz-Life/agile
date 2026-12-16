"""Synthetic auction generator. LABEL = which generative scenario produced the auction (set BEFORE any
detector runs). The detector is never consulted. Includes hard negatives (legit bidding wars,
high-value collectibles) and subtle positives so the task is not trivially separable."""
import numpy as np, pandas as pd, json, sys
SEED, N = 42, 800
SCENARIOS = {  # name: (probability, suspicious?)
    "normal": (0.58, 0), "normal_bidding_war": (0.14, 0), "normal_collectible": (0.08, 0),
    "shill_concentration": (0.08, 1), "rapid_repeat": (0.06, 1), "price_inflation": (0.04, 1), "subtle_shill": (0.02, 1)}

def gen_auction(rng, scenario, start):
    t = 0.0; bids = []; price = start; inc = max(100, int(start * 0.05))
    def add(who, gap_s, jump=1):
        nonlocal t, price
        t += gap_s; price += inc * max(1, int(jump)); bids.append((who, price, int(t * 1000)))
    if scenario == "normal":
        pool = [f"u{rng.integers(1000, 9999)}" for _ in range(rng.integers(3, 9))]
        for _ in range(rng.integers(4, 15)): add(rng.choice(pool), rng.exponential(2400) + 30, rng.integers(1, 4))
    elif scenario == "normal_bidding_war":   # 2 genuine rivals + a few others, quick exchanges
        a, b = "w1", "w2"; others = [f"o{i}" for i in range(rng.integers(1, 4))]
        for i in range(rng.integers(10, 22)): add(rng.choice([a, b]) if rng.random() < 0.85 else rng.choice(others), rng.exponential(70) + 8, rng.integers(1, 3))
    elif scenario == "normal_collectible":  # many bidders, big legitimate price growth
        pool = [f"c{i}" for i in range(rng.integers(8, 16))]
        for _ in range(rng.integers(12, 30)): add(rng.choice(pool), rng.exponential(1500) + 20, rng.integers(5, 16))
    elif scenario == "shill_concentration":
        shill = "s1"; pool = [f"r{i}" for i in range(rng.integers(2, 5))]
        for _ in range(rng.integers(8, 16)): add(shill if rng.random() < rng.uniform(0.65, 0.9) else rng.choice(pool), rng.exponential(500) + 15, rng.integers(1, 4))
    elif scenario == "rapid_repeat":
        pool = [f"r{i}" for i in range(rng.integers(3, 6))]; rep = "q1"
        for _ in range(rng.integers(8, 16)):
            if rng.random() < 0.55: add(rep, rng.uniform(3, 40), 1)
            else: add(rng.choice(pool), rng.exponential(300) + 20, rng.integers(1, 3))
    elif scenario == "price_inflation":
        pair = ["p1", "p2"]; pool = [f"r{i}" for i in range(rng.integers(2, 5))]
        for _ in range(rng.integers(8, 16)): add(rng.choice(pair) if rng.random() < 0.6 else rng.choice(pool), rng.exponential(150) + 10, rng.integers(8, 25))
    elif scenario == "subtle_shill":
        pool = [f"r{i}" for i in range(rng.integers(3, 6))]
        for _ in range(rng.integers(8, 14)): add("s9" if rng.random() < 0.55 else rng.choice(pool), rng.exponential(1800) + 60, rng.integers(1, 4))
    return bids

def main():
    rng = np.random.default_rng(SEED)
    names = list(SCENARIOS); probs = [SCENARIOS[n][0] for n in names]
    rows = []
    for i in range(N):
        sc = names[rng.choice(len(names), p=probs)]
        start = int(rng.choice([50000, 100000, 250000, 500000, 1000000]))
        bids = gen_auction(rng, sc, start)
        rows.append(dict(auction_id=i, scenario=sc, label=SCENARIOS[sc][1], starting_price_paise=start, bids_json=json.dumps(bids)))
    pd.DataFrame(rows).to_csv("results/synthetic_auctions.csv", index=False)
    json.dump(dict(seed=SEED, n=N, scenarios=SCENARIOS), open("results/generation_config.json", "w"), indent=2)
    df = pd.DataFrame(rows); print(f"wrote {len(df)} auctions; suspicious={df.label.sum()} normal={(1-df.label).sum()}"); print(df.scenario.value_counts().to_string())

if __name__ == "__main__": main()
