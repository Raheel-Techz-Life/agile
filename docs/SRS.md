# Software Requirements Specification (concise)
**Problem.** Online auctions are vulnerable to shill bidding and price inflation; operators need explainable alerts, not opaque verdicts.
**Scope.** Web app: auth, auction listings, server-authoritative bidding, rule-based detector, admin review, basic dashboard, synthetic-data evaluation. Out of scope: payments, shipping, ratings, email verification/reset, realtime sockets, ML, proxy bidding.
**Stakeholders.** Buyers/sellers (users), administrators, project evaluators.

## Functional requirements
| ID | Requirement | Status |
|---|---|---|
| F1 | Register, log in, log out; passwords hashed; roles user/admin | Implemented, tested |
| F2 | Create auction (title, description, category, start price, end time); browse/search/filter; detail page | Implemented; edit only by owner before first bid |
| F3 | Place bid: authenticated, auction Active and before deadline, ≥ current + increment, not own auction, server-validated | Implemented, tested |
| F4 | Concurrent bids cannot produce inconsistent winner; duplicate submissions deduplicated (Idempotency-Key) | Implemented, tested on FerretDB only |
| F5 | Deadline enforced server-side; ended auction outcome derived from accepted bids; "no winner" when no bids | Implemented (lazy close + 30 s sweep + startup reconcile) |
| F6 | Detector: 3 signals, 0–100 score, Low/Medium/High, triggered rules, generated explanation | Implemented, tested |
| F7 | Admin alert list; set Under Review / Dismissed / Action Required with note | Implemented, tested |
| F8 | Dashboard of live counts | Implemented (global counts only; no per-user "my bids" view) |
| F9 | Money stored as integer paise, shown in INR, times shown in IST | Implemented |

## Non-functional
Security basics (see THREAT_MODEL), responsive UI (built with responsive utilities; **not visually verified**), reproducible research (fixed seed, tested).
**Constraints/assumptions.** Single DB; polling (5 s) instead of sockets; detector thresholds are design choices, not validated values.
**Acceptance.** Test suite in TEST_REPORT passes; manual workflow Register → Login → Create → Bid → History → Review was exercised against the live API (curl), not through a browser.
