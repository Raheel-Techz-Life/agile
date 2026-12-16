# Rule-Based Detection of Simulated Suspicious Bidding in an Online Auction Prototype
## Abstract
We implement a three-signal, weighted, explainable detector (bid concentration, repetitive bidding, price escalation) inside an auction prototype and evaluate it on 800 synthetic auctions (157 labelled suspicious; seed 42) against a concentration-only baseline. With the specified default Medium threshold (40) the detector has precision 1.00 but recall 0.108 (17 of 157 caught), F1 0.195. Sweeping thresholds, the best detector F1 is 0.605 (threshold 20; precision 0.529, recall 0.707, FPR 0.154); the baseline's best is 0.594 (threshold 15). The difference is not evidence of superiority. Results are from simulated data and do not establish real-world performance.
**Keywords:** online auctions, shill bidding, rule-based detection, explainability, synthetic evaluation.
## 1. Introduction and problem
Shill bidding inflates auction prices by placing spurious bids on the seller's behalf. Operators need alerts a human can audit rather than automatic verdicts.
## 2. Research question
How effectively can a lightweight rule-based detector identify simulated suspicious bidding patterns?
## 3. Related work
Shill bidding detection in online English auctions has been studied by Trevathan and Read, who score bidders from behaviour across a series of auctions [1], extend this to colluding bidders [2], and catalogue undesirable and fraudulent auction behaviour [3]. Those works score bidders across multiple auctions; this prototype scores single auctions from three simple signals. No novelty claim is made.
## 4. System and detector
See `docs/SDD.md`. Risk = 0.4·Concentration + 0.3·Repetition + 0.3·Escalation, each signal normalised to 0–100 (concentration: top-bidder share 50%→0, 100%→100, ≥4 bids; repetition: share of consecutive same-bidder bids within 60 s; escalation: max price 1.5× start→0, 5×→100). Weights and normalisations are initial design choices, not tuned or established values. Output: score, category, triggered rules, generated explanation.
## 5. Experimental setup
See `research/README.md`. 800 auctions, seven generative scenarios including hard negatives and a subtle positive class; labels come from the scenario, not the detector. Thresholds 15, 20, 30, 40, 55, 70 for both methods.
## 6. Results (executed; `research/results/metrics.csv`)
| Method | Threshold | Precision | Recall | F1 | FPR | TP/FP/FN/TN |
|---|---|---|---|---|---|---|
| BidShield | 15 | 0.482 | 0.790 | 0.599 | 0.207 | 124/133/33/510 |
| BidShield | 20 | 0.529 | 0.707 | **0.605** | 0.154 | 111/99/46/544 |
| BidShield | 30 | 0.511 | 0.459 | 0.483 | 0.107 | 72/69/85/574 |
| BidShield | **40 (default Medium)** | 1.000 | 0.108 | 0.195 | 0.000 | 17/0/140/643 |
| BidShield | 55 | 1.000 | 0.006 | 0.013 | 0.000 | 1/0/156/643 |
| BidShield | 70 (default High) | – | 0.000 | 0.000 | 0.000 | 0/0/157/643 |
| Concentration only | 15 | 0.596 | 0.592 | **0.594** | 0.098 | 93/63/64/580 |
| Concentration only | 20 | 0.654 | 0.541 | 0.592 | 0.070 | 85/45/72/598 |
| Concentration only | 40 | 0.787 | 0.376 | 0.509 | 0.025 | 59/16/98/627 |
At threshold 40 the detector flagged: price_inflation 7/37, rapid_repeat 5/36, shill_concentration 5/67, subtle_shill 0/17, and none of the 643 normal auctions. Figures: `results/confusion_matrix.png`, `metrics_comparison.png`, `threshold_comparison.png`.
## 7. Discussion
(a) The default thresholds (40/70) are poorly matched to this formula: one saturated signal contributes at most 40 points (0.4×100), so a clearly concentrated auction rarely reaches Medium. A score of 70 was never reached by any auction in this dataset. (b) Lower thresholds recover recall at the cost of false positives: at 20, about 15% of normal auctions (99 of 643) would be flagged, which implies reviewer workload and wrongful scrutiny. Many of those are the designed hard negatives. (c) The three-signal detector's best F1 is within 0.011 of the single-signal baseline; with one seed and no intervals this is a tie, not a win. (d) Choosing the "best" threshold on the evaluation data is optimistic. (e) Subtle shilling (55% share, slow bids) is missed at every sensible threshold.
## 8. Threats to validity and limitations
Synthetic data authored alongside the detector (concept overlap); simulated fraud is not real fraud; single seed; thresholds selected in-sample; prevalence (19.6%) is arbitrary and strongly affects precision; single-auction view cannot see cross-auction or account-linkage patterns; detection latency not measured; no real auction data.
## 9. Ethical considerations
Scores can wrongly implicate legitimate bidders (see FPR). The system only raises alerts for human review and takes no automatic action.
## 10. Conclusion
On simulated data, the explainable detector is usable only after lowering its thresholds, and then trades recall against a substantial false-positive rate, performing about the same as a one-signal baseline. No real-world claim follows.
## Future work
Cross-auction signals, threshold selection on held-out seeds, confidence intervals over many seeds, real labelled data.
## References (verified via search 2026-10-29)
[1] J. Trevathan and W. Read, "Detecting Shill Bidding in Online English Auctions," in *Handbook of Research on Social and Organizational Liabilities in Information Security*, IGI Global, 2009, pp. 446–470. DOI 10.4018/978-1-60566-132-2.ch027.
[2] J. Trevathan and W. Read, "Investigating Shill Bidding Behaviour Involving Colluding Bidders," *Journal of Computers*, vol. 2, no. 10, 2007.
[3] J. Trevathan and W. Read, "Undesirable and Fraudulent Behaviour in Online Auctions," SCITEPRESS, 2006 (proceedings title not verified).
