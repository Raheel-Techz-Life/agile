# BidShield: Online Auction Platform with Rule-Based Suspicious-Bidding Detection

[![CI](https://github.com/Raheel-Techz-Life/agile/actions/workflows/ci.yml/badge.svg)](https://github.com/Raheel-Techz-Life/agile/actions/workflows/ci.yml)

Academic MVP. Users register, list auctions, bid; an explainable detector flags unusual bidding for **human review** (a flag is a warning, never proof of fraud, and never bans anyone automatically).

## Features
- Accounts with argon2id-hashed passwords and an httpOnly session cookie; rate-limited login/register.
- List, search and filter auctions; seller can edit before the first bid, or **cancel** an auction that has no bids.
- **Built for many bidders at once.** Each bid is one atomic compare-and-set that checks status, deadline, seller and price and, in the same write, moves the price, leader, count and (anti-sniping) the deadline. Two simultaneous bids can never both win, and an auction can never close between a late bid and its extension. Losing bids get `409` with `code` (`OUTBID`, `BID_TOO_LOW`, `AUCTION_CLOSED`) plus the live `currentPricePaise` and `minimumPaise`. Idempotent retries (`Idempotency-Key`), no self-bids, per-user bid rate limit (`BID_RATE_LIMIT`, default 30/min).
- **Live rooms (Server-Sent Events).** Everyone watching a lot sees new bids, deadline extensions, the close and the winner instantly, plus how many people are watching. The catalogue and home page update prices live. If the stream drops, pages refetch on reconnect and fall back to polling.
- **Bidder experience:** "You've been outbid" toast with a one-tap re-bid, quick-bid buttons (minimum / +1 / +4 steps), a guard against accidental extra zeros, the form disables itself the moment someone else raises the minimum, and a server-synced countdown that turns urgent in the final two minutes.
- **House style:** an auction-catalogue look (Fraunces / Inter / IBM Plex Mono, self-hosted), lot numbers, a bid ledger, a dark bidding console, and a live ticker of open lots.
- **Anti-sniping:** a bid in the final 2 minutes pushes the deadline out to now + 2 minutes (`ANTI_SNIPE_WINDOW_SEC`).
- **My activity** on the dashboard: your listings, and every auction you bid on marked Leading / Outbid / You won.
- Rule-based risk score (bid concentration, repetition, price escalation) with a plain-language explanation; admins review alerts.

**Stack:** React + TypeScript + Vite + Tailwind (client) · Node + Express 5 + TypeScript + Mongoose (server) · MongoDB-compatible DB · Vitest + Supertest · Python/Pandas/NumPy/Matplotlib (research).

## Hosted demo (no server or database)

If the site is hosted without the API (for example on Vercel), it switches to a built-in demo: sample lots, simulated bidders, and bids saved in the visitor's browser. Sign in from the login page as Mira, Kabir or Admin. Open two tabs of one browser to bid against yourself. "Reset demo" in the footer starts again.

- When the API answers, the demo code is never loaded. A server error shows as an error, not as sample data.
- Build with `VITE_DEMO=off` to disable the demo, or `VITE_DEMO=on` to force it.
- The demo runs in the browser, so it is not secure or shared between devices. The bidding guarantees and tests described here apply to the real server.
- `vercel.json` and `client/public/_redirects` make direct links such as `/auctions` work.

## Layout
```
client/    React app (Vite dev server proxies /api to :4000)
server/    Express API, models, bid engine, detector, tests
research/  synthetic data, evaluation, baseline, results, report
docs/      SRS, SDD, THREAT_MODEL, TEST_REPORT, DEVOPS
jira/      backlog and Jira automation
scripts/   smoke test, start-virtual-mongo.sh (Linux)
```

## Run it
1. **Database (pick one)**
   - *Virtual Mongo, any OS, nothing to install (quickest):* `cd server && npm install && npm run dev:memory`. It downloads a `mongod` binary on first run, starts the API on an in-memory DB (data lost on exit) and seeds demo users and auctions (password `DemoPass123!`, e.g. `mira@demo.bidshield.local`). Verified on Windows 11. Admin seeding below does not apply in this mode.
   - *Virtual Mongo on Linux (verified):* `scripts/start-virtual-mongo.sh` runs FerretDB on SQLite at `127.0.0.1:27017`.
   - *Real MongoDB:* set `MONGO_URI` in `server/.env`.
2. `cp .env.example server/.env`, then set `JWT_SECRET` and `ADMIN_PASSWORD`.
3. `cd server && npm install && npm run seed && npm start` → API on `:4000` (`/health`).
4. `cd client && npm install && npm run dev` → http://localhost:5173.

## API (`/api/v1`)
| Method | Path | Who | Purpose |
|---|---|---|---|
| POST | `/auth/register`, `/auth/login`, `/auth/logout` | anyone | session cookie in / out |
| GET | `/auth/me` | anyone | current user or `null` |
| GET | `/auctions?search=&category=&status=` | anyone | list (newest 100) |
| POST | `/auctions` | signed in | create a listing |
| GET | `/auctions/:id` | anyone | details, bid history, outcome |
| PATCH | `/auctions/:id` | seller | edit title/description before the first bid |
| POST | `/auctions/:id/cancel` | seller | cancel an active auction with no bids |
| POST | `/auctions/:id/bids` | signed in | place a bid (`Idempotency-Key` header optional); returns `extendedTo` when anti-sniping moved the deadline |
| GET | `/me/activity` | signed in | my listings and my bids |
| GET | `/auctions/:id/events` | anyone | SSE stream for one lot: `hello`, `bid`, `viewers`, `ended`, `cancelled`, `updated` |
| GET | `/events` | anyone | SSE stream of `bid` / `ended` / `cancelled` for every lot |
| GET | `/stats` | signed in | platform counts |
| GET / PATCH | `/admin/alerts`, `/admin/alerts/:id` | admin | review flagged auctions |

## Tests
- Server: `cd server && npm test` (Vitest + Supertest, 38 tests including a concurrency suite). Starts its own throwaway in-memory MongoDB, so no database setup is needed. To run against another server set `TEST_MONGO_URI` (the database in that URI is **dropped**).
- Client: `cd client && npm run build` (type check + production build).
- CI: `.github/workflows/ci.yml` runs all three suites on every push and pull request, then builds the Docker images, starts the full system and smoke-tests it. Jira setup, Docker and releases: `docs/DEVOPS.md`.
- Research: `cd research && python -m venv .venv && .venv/bin/pip install -r requirements.txt` (Windows: `.venv\Scripts\pip`), then `python generate_data.py && python evaluate.py && python -m pytest -q`.
- Results and caveats: `docs/TEST_REPORT.md`, `research/RESEARCH_REPORT.md`.

## Status
See "NOT done / known gaps" in `docs/TEST_REPORT.md`. Key ones: no password reset or email verification; no CSRF token (SameSite=Lax cookie only); no automated browser/E2E tests.

## Production notes
- With `NODE_ENV=production` the API refuses to start unless `JWT_SECRET` is set and at least 32 characters; the session cookie is then `Secure`.
- Behind a reverse proxy set `TRUST_PROXY=1` so rate limiting sees real client IPs, and disable response buffering for `/api/v1/*/events` (the API already sends `X-Accel-Buffering: no` for nginx).
- Live updates use an in-process event bus, so run **one** API instance; scaling out needs a shared bus (Redis pub/sub or MongoDB change streams). Concurrency guarantees assume real MongoDB (single-document atomic updates); FerretDB is fine for demos only.
