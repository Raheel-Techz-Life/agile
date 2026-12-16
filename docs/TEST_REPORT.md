# Test report

## Update 2026-12-16 (b): concurrency, live rooms, redesign
| Suite | Command | Result |
|---|---|---|
| Server | `cd server && npm test` | **38 passed, 0 failed**, run 6× consecutively: 6/6 |
| Type checks / client build | `tsc --noEmit`, `vite build` | clean / succeeds |

**Bugs found and fixed in the bid engine (real races on MongoDB):**
1. After every accepted bid the server re-derived price and leader from the bid log. With two bids in flight, that could briefly *lower* the cached price (the second bid's row wasn't written yet) and let a third, lower bid through. Fixed: the atomic compare-and-set is now the only writer of price/leader/count on the success path.
2. Anti-sniping ran as a separate update after the bid. A closing sweep landing in between could end the auction without the extension. Fixed: the extension is part of the same atomic pipeline update (`$max` on `endTime`).
3. Closing read the winner from the bid log, which could miss a bid accepted a moment before the close but not yet written. Fixed: the winner comes from the atomically claimed auction document.

**New concurrency suite (`tests/concurrency.test.ts`, 8 tests):** 5 rounds of 8 bidders firing 48 bids at once (every response 201/409, never 500; price = highest bid; leader = its bidder; count = rows; accepted amounts always one step apart; every 409 carries the live minimum); 10 parallel requests with one Idempotency-Key → one bid; 20 rounds of cancel racing a bid → exactly one wins; 10 rounds of bids racing the closing sweep → winner is always the highest accepted bid; simultaneous last-second bids all extend the deadline; 20 parallel closers → one close; SSE: viewer counts, bid, end and cancel events reach every watcher and the marketplace stream.

**Browser check (two users):** Mira watching a lot while Nisha and Kabir bid from the command line. Mira saw each bid arrive live (ledger row flash, price update, "You've been outbid" toast with a re-bid button), and her stale ₹86,000 entry was blocked in the form once Nisha's ₹86,000 arrived. She then bid the new minimum with a quick-bid button. Viewer counts rise and fall with connections. Redesigned home, catalogue and lot pages checked at 800 px and 1280 px wide.

**Not covered:** bid rate limiter (disabled in tests); multi-instance deployment (single-process event bus by design); no automated browser tests.

---

## Update 2026-12-16 (Windows 11, Node 24.19.0, Vitest 5.0.5, **real `mongod` via mongodb-memory-server**)
| Suite | Command | Result |
|---|---|---|
| Server | `cd server && npm test` | **30 passed, 0 failed**, run 3× consecutively: 3/3 |
| Type checks | `tsc --noEmit` (server, client) | clean |
| Client build | `vite build` | succeeds |
| Research | `python -m pytest -q` | not run locally (deps not installed); runs in CI |

New tests (11): logout clears the cookie; duplicate email → 409; anti-sniping extends a late deadline to now + 120 s; an early bid leaves the deadline alone; only the seller can cancel, cancelled auctions refuse bids, double-cancel → 409; cancel refused once a bid exists; `/me/activity` lists listings and bids with correct leading/won flags; unknown API route → JSON 404; invalid id → 400; production config guard (2 tests). The "winner after closure" test now fast-forwards the deadline instead of sleeping (a sleep would be extended by anti-sniping).

**This closes two earlier gaps:** the suite now runs against real MongoDB (not FerretDB), and the concurrency test (20 rounds × 6 simultaneous bids) passes there.

**Manual browser check (in-app browser, `npm run dev:memory` + Vite):** logged in as a demo user; dashboard shows stats plus "My bids" (Leading / Did not win) and "My listings"; created an auction, saw the seller-only **Cancel auction** button, cancelled it, page shows "Cancelled by the seller."; placed a ₹5,200 bid through the form, history and price updated; unknown URL shows the 404 page.

---

## Original report
**Executed:** 2026-10-29. **Environment:** Linux sandbox, Node 22.22.2, Python 3.12.3, Vitest 5.0.5, **FerretDB 1.24.0 on SQLite as the MongoDB-compatible database (not real MongoDB)**.

## Results (actual)
| Suite | Command | Result |
|---|---|---|
| Server (API, integration, detector) | `cd server && npm test` | **19 passed, 0 failed** (re-run 5× consecutively after the concurrency fix: 5/5) |
| Research | `cd research && python -m pytest -q` | **4 passed, 0 failed** |
| Type checks | `tsc --noEmit` (server, client) | clean |
| Client build | `npm run build` | succeeds |
| Dependency audit | `npm audit` (server) | 0 vulnerabilities reported |

## What the 19 server tests cover
Hashed passwords never returned; wrong-password login rejected; valid bid accepted + history; below-increment rejected; unauthenticated rejected; self-bid rejected; post-deadline rejected; client-supplied price/status rejected; winner and final price after closure; no-bid auction → "no winner" and repeated closure idempotent; duplicate Idempotency-Key → one bid; 20 rounds of 6 simultaneous equal bids (exactly one 201, five 409, no 500, stored leader matches stored bid); seller-only edit and edit-lock after first bid; non-admin blocked from admin routes (401/403); flagged auction gets explanation + admin review stored and bids untouched; stats match DB; 3 detector unit tests (clean→Low, abusive→High with explanation, configurable thresholds).
The 4 research tests: metrics on a known tiny dataset, zero-division safety, Python detector equals TypeScript on a reference input, dataset generation byte-identical across runs.

## Manual verification (live API via curl, real cookies)
Register 3 users → create auction → valid bid → too-low, self-bid, anonymous bid rejected → 6 rapid bids by one user → alert produced (score 83.6, High, three rules, explanation) → non-admin 403 → admin login → review set "Under Review" with note → stats counts correct → no hash in responses. Vite dev proxy to the API confirmed (`/api/v1/auth/me`).

## Defect found and fixed during testing
The concurrency test was flaky (≈6% of losing requests returned 500). Cause: on FerretDB/SQLite, conditional updates are not atomic under concurrency, so two racing bids could both pass; the unique index stopped the duplicate but surfaced as a 500, and the cached `leadingBidder` could point at the loser. Fix: bid log is the source of truth (cache and winner derived from it), duplicate-key race → 409. Not yet verified on real MongoDB.

## NOT done / known gaps
- ~~No real-MongoDB run~~ (done 2026-12-16 via mongodb-memory-server).
- **No browser/E2E tests; UI never viewed or exercised in a browser** (layout, responsiveness, accessibility unverified).
- No Playwright, no coverage measurement, no Docker. ~~No CI~~ (GitHub Actions added 2026-12-16).
- Rate limiting implemented but not tested; no CSRF token; no password reset/email verification; no audit-event log; no user-management page. ~~No anti-sniping; no "my bids" page~~ (added 2026-12-16).
- Admin accounts can only be created by `npm run seed`.
