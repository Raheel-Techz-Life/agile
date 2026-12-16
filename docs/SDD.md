# Software Design (concise)
```mermaid
flowchart LR
  B[React client] -- REST + httpOnly cookie --> A[Express API]
  A --> R[routes: zod validation, auth, role checks]
  R --> S1[services/auctions: bid engine, closure]
  R --> S2[services/detector: pure scoring]
  S1 --> M[(MongoDB-compatible DB)]
  S1 --> S2
  P[research/ Python] -. mirrors .-> S2
```
**Bid placement (server-authoritative).** (1) replay check by `Idempotency-Key`; (2) reject self-bid; (3) lazily close if expired; (4) conditional update `status=Active AND endTime>now AND currentPrice ≤ amount − increment`; (5) insert Bid; (6) a unique index on (auction, amount) rejects a racing duplicate → 409; (7) recompute cached price/leader/count **from the Bid collection**, which is the source of truth.
**Closure.** Atomic claim `Active→Ended` (only one caller wins), then winner/final price are derived from the highest stored bid. Triggered lazily on reads/bids, by a 30 s sweep, and at startup. Repeated calls are no-ops (tested).
**Detector.** Pure function `assess(bids, startingPrice, config)`. Signals: concentration = (top-bidder share − 0.5)/0.5 (needs ≥4 bids); repetition = share of same-bidder consecutive bids ≤60 s apart; escalation = (max/start − 1.5)/3.5. Each clamped to 0–100. Risk = 0.4C + 0.3R + 0.3P. Medium ≥40, High ≥70, configurable in `server/src/config`. Rules "trigger" at signal ≥40. Re-scoring never overwrites admin review fields.
**Models.** User, Auction, Bid, FraudAssessment (see `server/src/models/index.ts`). Indexes: auction.seller/category/status/endTime; bid (auction,createdAt), unique (auction,amount), unique (bidder,idempotencyKey); assessment unique auction.
**Errors.** Zod → 400 with details; domain errors → 4xx; everything else → generic 500 with no stack trace.
