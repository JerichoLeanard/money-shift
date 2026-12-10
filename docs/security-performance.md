# Money Shift — Security Hardening & Performance Optimization (Phase 8)

## 1. Threat-Mapped Security Controls

| Control | Implementation | Threat Mitigated | Automated / Live Verification |
| :--- | :--- | :--- | :--- |
| **HTTP Security Headers (API)** | `helmet()` in `backend/src/app.ts` (`X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Strict-Transport-Security`, API CSP, stripped `X-Powered-By`) | Clickjacking, MIME-sniffing XSS, server fingerprinting | `security.hardening.test.ts` + `curl -i /api/v1/health` |
| **Production Edge Headers (SPA)** | Hardened `frontend/nginx.conf` (`server_tokens off`, `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`, self-hosted PWA CSP) | Static asset framing, unauthorized script/connect origins, version disclosure | Verified in production Nginx config |
| **Strict CORS Origin Allowlist** | Env-parsed `CORS_ORIGINS` allowlist in `env.ts` + origin callback in `app.ts` (blocks wildcards in production) | Cross-origin abuse from untrusted web origins | `security.hardening.test.ts` (allows `localhost:5173`, rejects untrusted origin with `401`) |
| **Brute-Force & Flood Rate Limiting** | `express-rate-limit` (`draft-7` headers) with `trust proxy`: `15 req / 15 min` on `/api/v1/auth` and `300 req / 15 min` on `/api/v1` | Credential stuffing, registration spam, endpoint flooding behind reverse proxies | `security.hardening.test.ts` (verifies `429 AUTH_RATE_LIMIT_EXCEEDED`) |
| **Request Size & Upload Ceilings** | `express.json({ limit: "1mb" })` mapped to `413 PAYLOAD_TOO_LARGE` + route-scoped `multer` (`memoryStorage`, 2 MB cap) | Memory exhaustion / large-payload DoS | `security.hardening.test.ts` (1.2 MB JSON → `413`) |
| **Production Secret Guardrails** | Startup validation in `backend/src/config/env.ts` requiring `JWT_SECRET >= 32` chars, rejecting known default placeholders, and requiring explicit `CORS_ORIGINS` in `production` | Token forgery via weak or default `.env.example` keys | Fail-fast startup check in `env.ts` |
| **Structured JSON Observability** | `requestLogger.ts` (`X-Request-Id`, method, sanitized path without query string, status, latency) + sanitized `errorHandler.ts` logs | Blind production debugging and accidental token/password/PII log leakage | `X-Request-Id` verified in headers and error logs |
| **Core Ledger & Auth Invariants** | Parameterized `pg` queries, `bcryptjs` (cost 12) + `DUMMY_PASSWORD_HASH`, `user_id`-scoped `404` IDOR isolation, `ORDER BY id ASC FOR UPDATE` transfer locks | SQL injection, timing enumeration, IDOR, concurrent transfer deadlocks | Verified across Phases 5 & 7 (`auth-idor`, `transfers-ledger`, `csv-import`) |

---

## 2. Database Query & Index Optimization (`EXPLAIN ANALYZE`)

### SARGable Date Predicates & Targeted Indexes (`002_performance_indexes.sql`)
1. **Eliminated Non-SARGable `TO_CHAR()` Filters:** Rewrote `getMonthlyTotals` and `getMonthlyCategoryBreakdown` in `backend/src/modules/budgets/budgets.repository.ts` from `TO_CHAR(occurred_on, 'YYYY-MM') = $2` to half-open sargable bounds (`occurred_on >= $2::date AND occurred_on < ($2::date + INTERVAL '1 month')`), allowing PostgreSQL's planner to use B-tree range scans as the ledger scales.
2. **Added Targeted Composite & Partial Covering Indexes (`backend/migrations/002_performance_indexes.sql`):**
   - `idx_transactions_user_type_occurred` on `(user_id, type, occurred_on DESC, created_at DESC)` for type-filtered ledger pagination.
   - `idx_transactions_forecast_variable` on `(user_id, occurred_on DESC, category_id) INCLUDE (amount_minor) WHERE type = 'EXPENSE' AND recurring_rule_id IS NULL` to support Index-Only Scans for historical variable spend averages in forecasting.
3. **Pagination Upper Bounds:** Verified `listTransactionsQuerySchema` enforces `page >= 1` and `1 <= limit <= 100` (default `20`).
4. **Caching Evaluation (No Redis Added):** PostgreSQL 16 query execution times measured `0.048 ms – 0.581 ms` on local benchmarks, and financial ledger writes require immediate read-after-write balance consistency. Introducing Redis cache invalidation at single-node scale would add operational complexity and stale-balance risk without measurable latency gain.

---

## 3. Frontend Production Bundle Splitting (`React.lazy` + `Suspense`)

Converting all 11 route pages in `frontend/src/App.tsx` to `React.lazy` dynamic imports eliminated Vite's `>500 kB` single-chunk warning and reduced initial entry payload size:

| Build Metric | Before (`b01ba17`) | After (Phase 8) | Delta |
| :--- | :--- | :--- | :--- |
| **Initial Entry JS Chunk** | `610.78 kB` raw (`150.67 kB` gzip) | `378.03 kB` raw (`115.63 kB` gzip) | **-232.75 kB (-38.1% raw / -23.3% gzip)** |
| **On-Demand Route Chunks** | 1 monolithic JS bundle | 11 lazy route chunks (`5.29 kB – 64.18 kB` raw) | Loaded only when visited |
| **Vite `>500 kB` Advisory** | Triggered | **Resolved (0 warnings)** | Clean production build |
