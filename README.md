# BidShield: Online Auction Platform with Rule-Based Suspicious-Bidding Detection

[![CI](https://github.com/Raheel-Techz-Life/SE/actions/workflows/ci.yml/badge.svg)](https://github.com/Raheel-Techz-Life/SE/actions/workflows/ci.yml)

Academic MVP. Users register, list auctions, bid; an explainable detector flags unusual bidding for **human review** (a flag is a warning, never proof of fraud, and never bans anyone automatically).

## Features
- Accounts with argon2id-hashed passwords and an httpOnly session cookie; rate-limited login/register.
- List, search and filter auctions; seller can edit before the first bid, or **cancel** an auction that has no bids.
- Server-validated bidding: atomic compare-and-set, minimum increment, idempotent retries (`Idempotency-Key`), no self-bids.
- **Anti-sniping:** a bid in the final 2 minutes pushes the deadline out to now + 2 minutes (`ANTI_SNIPE_WINDOW_SEC`).
- **My activity** on the dashboard: your listings, and every auction you bid on marked Leading / Outbid / You won.
- Rule-based risk score (bid concentration, repetition, price escalation) with a plain-language explanation; admins review alerts.

**Stack:** React + TypeScript + Vite + Tailwind (client) · Node + Express 5 + TypeScript + Mongoose (server) · MongoDB-compatible DB · Vitest + Supertest · Python/Pandas/NumPy/Matplotlib (research).

## Layout
```
client/    React app (Vite dev server proxies /api to :4000)
server/    Express API, models, bid engine, detector, tests
research/  synthetic data, evaluation, baseline, results, report
docs/      SRS, SDD, THREAT_MODEL, TEST_REPORT
scripts/   start-virtual-mongo.sh (Linux)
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
| GET | `/stats` | signed in | platform counts |
| GET / PATCH | `/admin/alerts`, `/admin/alerts/:id` | admin | review flagged auctions |

## Tests
- Server: `cd server && npm test` (Vitest + Supertest, 30 tests). Starts its own throwaway in-memory MongoDB, so no database setup is needed. To run against another server set `TEST_MONGO_URI` (the database in that URI is **dropped**).
- Client: `cd client && npm run build` (type check + production build).
- CI: `.github/workflows/ci.yml` runs all three suites on every push and pull request.
- Research: `cd research && python -m venv .venv && .venv/bin/pip install -r requirements.txt` (Windows: `.venv\Scripts\pip`), then `python generate_data.py && python evaluate.py && python -m pytest -q`.
- Results and caveats: `docs/TEST_REPORT.md`, `research/RESEARCH_REPORT.md`.

## Status
See "NOT done / known gaps" in `docs/TEST_REPORT.md`. Key ones: no password reset or email verification; no CSRF token (SameSite=Lax cookie only); no automated browser/E2E tests.

## Production notes
- With `NODE_ENV=production` the API refuses to start unless `JWT_SECRET` is set and at least 32 characters; the session cookie is then `Secure`.
- Behind a reverse proxy set `TRUST_PROXY=1` so rate limiting sees real client IPs.
