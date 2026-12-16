"""Evaluates the detector and a concentration-only baseline on the synthetic dataset."""
import json, numpy as np, pandas as pd
import matplotlib; matplotlib.use("Agg"); import matplotlib.pyplot as plt
from detector import score, concentration

def confusion(y_true, y_pred):
    y_true, y_pred = np.asarray(y_true, bool), np.asarray(y_pred, bool)
    return dict(tp=int((y_true & y_pred).sum()), fp=int((~y_true & y_pred).sum()), fn=int((y_true & ~y_pred).sum()), tn=int((~y_true & ~y_pred).sum()))

def metrics(cm):
    tp, fp, fn, tn = cm["tp"], cm["fp"], cm["fn"], cm["tn"]
    div = lambda a, b: a / b if b else 0.0
    p, r = div(tp, tp + fp), div(tp, tp + fn)
    return dict(precision=p, recall=r, f1=div(2 * p * r, p + r), false_positive_rate=div(fp, fp + tn), **cm)

def run():
    df = pd.read_csv("results/synthetic_auctions.csv")
    risk, conc = [], []
    for _, row in df.iterrows():
        bids = [tuple(b) for b in json.loads(row.bids_json)]
        risk.append(score(bids, row.starting_price_paise)[0]); conc.append(concentration(sorted(bids, key=lambda b: b[2])))
    df["risk"], df["conc"] = risk, conc
    y = df.label.values
    rows = []
    for t in (15, 20, 30, 40, 55, 70):
        rows.append(dict(method="BidShield (3 signals)", threshold=t, **metrics(confusion(y, df.risk >= t))))
    for t in (15, 20, 30, 40, 55, 70):
        rows.append(dict(method="Baseline (concentration only)", threshold=t, **metrics(confusion(y, df.conc >= t))))
    res = pd.DataFrame(rows); res.to_csv("results/metrics.csv", index=False)
    df.drop(columns=["bids_json"]).to_csv("results/per_auction_scores.csv", index=False)
    # per-scenario recall/flag-rate at the default Medium threshold (40)
    sc = df.assign(flagged=df.risk >= 40).groupby("scenario").agg(n=("label", "size"), flagged=("flagged", "sum")); sc["flag_rate"] = sc.flagged / sc.n
    sc.to_csv("results/per_scenario_flag_rate_t40.csv")
    # figures: default config (t=40) and each method's best-F1 threshold (selected on this same data => optimistic)
    pick = lambda m, t: res[(res.method.str.startswith(m)) & (res.threshold == t)].iloc[0]
    best = lambda m: res[res.method.str.startswith(m)].sort_values(["f1", "threshold"], ascending=[False, False]).iloc[0]
    bs_def, bs_best, bl_best = pick("BidShield", 40), best("BidShield"), best("Baseline")
    fig, axes = plt.subplots(1, 2, figsize=(9, 4))
    for ax, row, ttl in ((axes[0], bs_def, "Default threshold 40"), (axes[1], bs_best, f"Best-F1 threshold {int(bs_best.threshold)}")):
        cm = np.array([[row.tn, row.fp], [row.fn, row.tp]]); ax.imshow(cm, cmap="Blues"); ax.set_xticks([0, 1], ["Pred normal", "Pred flagged"]); ax.set_yticks([0, 1], ["Actual normal", "Actual susp."])
        for i in range(2):
            for j in range(2): ax.text(j, i, int(cm[i, j]), ha="center", va="center", fontsize=14, color="white" if cm[i, j] > cm.max() / 2 else "black")
        ax.set_title(f"BidShield: {ttl}", fontsize=10)
    fig.tight_layout(); fig.savefig("results/confusion_matrix.png", dpi=150); plt.close(fig)
    ks = ["precision", "recall", "f1", "false_positive_rate"]; x = np.arange(len(ks)); w = 0.27; fig, ax = plt.subplots(figsize=(8, 4))
    for off, row, lab in ((-w, bs_def, "BidShield t=40 (default)"), (0, bs_best, f"BidShield t={int(bs_best.threshold)} (best F1)"), (w, bl_best, f"Concentration-only t={int(bl_best.threshold)} (best F1)")):
        ax.bar(x + off, [row[k] for k in ks], w, label=lab)
    ax.set_xticks(x, ["Precision", "Recall", "F1", "FPR"]); ax.set_ylim(0, 1); ax.legend(fontsize=8); ax.set_title("Detector vs baseline (synthetic data, seed 42)"); fig.tight_layout(); fig.savefig("results/metrics_comparison.png", dpi=150); plt.close(fig)
    ths = sorted(res.threshold.unique()); fig, ax = plt.subplots(figsize=(7, 4))
    for m, lab in (("BidShield", "BidShield"), ("Baseline", "Concentration-only")):
        d = res[res.method.str.startswith(m)].sort_values("threshold"); ax.plot(d.threshold, d.f1, marker="o", label=f"{lab} F1"); ax.plot(d.threshold, d.recall, marker="x", ls="--", label=f"{lab} recall")
    ax.set_xlabel("Flagging threshold"); ax.set_ylim(0, 1); ax.legend(fontsize=8); ax.set_title("Threshold comparison"); fig.tight_layout(); fig.savefig("results/threshold_comparison.png", dpi=150); plt.close(fig)
    pd.set_option("display.width", 200); print(res.round(3).to_string(index=False)); print(); print(sc.round(3).to_string())

if __name__ == "__main__": run()
