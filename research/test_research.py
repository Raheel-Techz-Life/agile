import json, subprocess, sys
from evaluate import confusion, metrics
from detector import score

def test_metrics_on_known_dataset():
    y    = [1, 1, 1, 0, 0, 0, 0, 0]
    pred = [1, 1, 0, 1, 0, 0, 0, 0]
    cm = confusion(y, pred); assert cm == dict(tp=2, fp=1, fn=1, tn=4)
    m = metrics(cm)
    assert abs(m["precision"] - 2/3) < 1e-9 and abs(m["recall"] - 2/3) < 1e-9
    assert abs(m["f1"] - 2/3) < 1e-9 and abs(m["false_positive_rate"] - 1/5) < 1e-9

def test_metrics_zero_division_is_safe():
    m = metrics(dict(tp=0, fp=0, fn=3, tn=5)); assert m["precision"] == 0 and m["recall"] == 0 and m["f1"] == 0

def test_python_detector_matches_typescript_reference():
    T0 = 1_700_000_000_000
    bids = [("z" if i == 9 else "a", 100000 * (1 + i), T0 + i * 10_000) for i in range(10)]
    risk, c, r, p = score(bids, 100000)
    assert (risk, c, p) == (88.7, 80, 100) and abs(r - 88.88888888888889) < 1e-9  # values printed by server/src/services/detector.ts

def test_generation_is_reproducible():
    import generate_data, pandas as pd, hashlib
    generate_data.main(); a = hashlib.sha256(open("results/synthetic_auctions.csv", "rb").read()).hexdigest()
    generate_data.main(); b = hashlib.sha256(open("results/synthetic_auctions.csv", "rb").read()).hexdigest()
    assert a == b
