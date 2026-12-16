# Threat model (concise, MVP scope)
| Threat | Control implemented | Test | Residual risk |
|---|---|---|---|
| Bid manipulation by editing client requests | Server recomputes everything; `.strict()` schemas reject price/status fields | "ignores client-supplied price/status fields" | none known |
| Self-bidding | Server check + conditional-update filter | "seller cannot bid on own auction" | alt accounts (detector may flag, not prevent) |
| Late bids | Deadline checked server-side (lazy close) | "bid after the deadline" | client clock irrelevant; server clock trusted |
| Concurrent / duplicate bids | Conditional update + unique indexes + log-derived outcome; Idempotency-Key | concurrency (20 rounds), idempotency tests | **Verified only on FerretDB/SQLite** where conditional update is *not* atomic; real MongoDB untested |
| Unauthorized listing edits | Ownership check; only title/description, only before first bid | edit test | none known |
| Unauthorized admin access | Role middleware on every admin route | admin 401/403 test | single admin role, no MFA |
| Credential leakage | argon2id hashing, `select:false`, never serialized | auth test | no password reset/lockout |
| Brute force | express-rate-limit on login/register (in-memory) | not tested (limit raised in tests) | resets on restart; per-IP only |
| Session theft / CSRF | httpOnly, SameSite=Lax cookie, 12 h expiry, CORS allowlist | not tested | no CSRF token, no server-side revocation on logout |
| False-positive accusations | Alerts require human review; no automatic action; explanation says "not proof of fraud" | review test | detector precision/recall measured only on synthetic data |
| Audit tampering | **No audit log implemented**; only the admin decision fields on the assessment | — | a DB operator can alter anything |
**Not covered:** uploads (none), payments, device/IP analysis, email flows, DoS beyond request-size limit (50 kB) and auth rate limit.
