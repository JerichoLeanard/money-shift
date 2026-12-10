# Money Shift — Testing & Quality Assurance Architecture (Phase 7)

## 1. Testing Strategy & Pyramid

Money Shift enforces strict financial invariants—exact integer minor-unit (`BIGINT` centavo) arithmetic, deadlock-safe paired transfers, SHA-256 CSV deduplication, UTC month-end recurrence clamping, and multi-tenant isolation. Automated verification is organized into three layers inside Docker:

| Layer | Runner & Environment | Target Surface | Files / Tests |
| :--- | :--- | :--- | :--- |
| **Backend Domain Unit Tests** | Vitest (`node`, zero I/O) | `backend/src/domain/*.ts` | 4 files / 25 tests |
| **Backend HTTP + SQL Integration Tests** | Vitest + Supertest against `createApp()` & real PostgreSQL 16 (`moneyshift_test`) | `backend/src/modules/*` & `migrations/001_init.sql` | 4 files / 13 tests |
| **Frontend Precision & Client Unit Tests** | Vitest (`node` with stubbed `fetch` & `localStorage`) | `frontend/src/utils/money.ts` & `frontend/src/api/client.ts` | 2 files / 19 tests |
| **Total Automated Suite** | **Vitest + Supertest** | **End-to-End Financial & API Invariants** | **10 files / 57 tests** |

---

## 2. Isolated PostgreSQL Test Database (`moneyshift_test`)

Integration tests run real SQL queries and HTTP requests without mocking `pg.Pool`, exercising `001_init.sql` `CHECK` constraints, `ON DELETE RESTRICT` foreign keys, partial unique indexes (`ON CONFLICT DO NOTHING`), `ORDER BY id ASC FOR UPDATE` row locking, and transaction rollbacks[cite: 2, 3].

Three safeguards protect the `moneyshift_db` development database from accidental mutation or truncation[cite: 2, 3]:

1. **Pre-Import Environment Rewrite (`backend/tests/setupEnv.ts`):** Loaded via Vitest `setupFiles` before any application module imports `backend/src/config/env.ts`, rewriting `DATABASE_URL` to target `/moneyshift_test`[cite: 2, 3].
2. **Runtime SQL Database Guard (`backend/tests/helpers/testDb.ts`):** `assertConnectedToTestDb()` queries `SELECT current_database()` before running migrations or `TRUNCATE` and throws immediately if the active database is not `moneyshift_test`[cite: 2, 3].
3. **Sequential File Execution (`fileParallelism: false` in `backend/vitest.config.ts`):** Integration test files run sequentially and execute `TRUNCATE TABLE ... RESTART IDENTITY CASCADE` in `beforeEach` so tests stay order-independent without worker race conditions[cite: 2, 3].

---

## 3. Automated Test Matrix

### Backend Pure Domain Unit Tests (`backend/tests/unit/`)
- **`autoCategorize.test.ts` (4 tests):** Merchant whitespace/case normalization, ascending priority keyword matching without input mutation, blank-keyword ignoring, and unmatched fallback (`null`)[cite: 2, 3].
- **`csvImport.test.ts` (8 tests):** Strict ISO calendar validation (`2026-02-30` and non-leap `2025-02-29` rejected; leap days accepted), zero-float centavo parsing (`-0.29`, `+1.15`, `1,250.5`), `>2` decimal and `MAX_SAFE_INTEGER` rejection, UTF-8 BOM + CRLF + quoted CSV parsing, physical line error reporting across blank lines, and deterministic per-account `daily_seq` SHA-256 deduplication hashes[cite: 2, 3].
- **`recurrenceCalculator.test.ts` (7 tests):** Leap-year and century non-leap `daysInMonth`, Edge Case A `anchorDay: 31` month-end clamping (`Jan 31` → `Feb 28/29` → `Mar 31` → `Apr 30` → `May 31`), `isActive` / `startDate` / `endDate` bounds, and UTC-stable `WEEKLY` / `BIWEEKLY` stepping[cite: 2, 3].
- **`forecastEngine.test.ts` (6 tests):** Zero-balance non-negative boundary vs. `firstDeficitMonth` / `lowestBalanceMonth` tracking, Edge Case B zero-history fallback (`confidenceLevel: "LOW"`, no divide-by-zero), `MEDIUM` (`<3` months) and `HIGH` (`>=3` months) confidence thresholds, cross-year compounding, 4-week vs. 5-week calendar months, and non-destructive What-If luxury cuts + stacked one-time purchases[cite: 2, 3].

### Backend HTTP + PostgreSQL Integration Tests (`backend/tests/integration/`)
- **`auth-idor.test.ts` (4 tests):** `GET /api/v1/health`, case-normalized registration, duplicate email `409`, invalid login `401`, `/auth/me`, `PATCH /auth/currency`, unauthenticated `401` guards, and multi-tenant IDOR isolation returning `404` when User B targets User A accounts, categories, rules, or transactions[cite: 2, 3].
- **`transfers-ledger.test.ts` (3 tests):** Keyword priority auto-categorization, `ON DELETE RESTRICT` `409` protection on referenced categories, atomic two-leg paired transfers (`category_id IS NULL`), same-account `400`, cross-user destination `404`, and atomic deletion of either transfer leg removing both rows and reversing both balances[cite: 2, 3].
- **`csv-import.test.ts` (3 tests):** Multipart CSV upload (`201`) preserving identical same-day charges via `daily_seq`, re-upload duplicate skipping via `uq_transactions_account_dedupe`, atomic `400` rollback when any row fails validation (`2026-02-30`), and cross-user account `404` isolation[cite: 2, 3].
- **`recurring-budgets-forecast.test.ts` (3 tests):** Clamped 31st-of-month recurring materialization and idempotent re-runs (`ON CONFLICT DO NOTHING`), monthly analytics excluding internal transfers, `80%` (`BUDGET_WARNING`) and `100%` (`BUDGET_EXCEEDED`) alert deduplication via `uq_alerts_user_context`, non-liquid credit card exclusion from baseline liquid reserves, and non-destructive `POST /forecast/simulate`[cite: 2, 3].

### Frontend Unit Tests (`frontend/tests/unit/`)
- **`money.test.ts` (14 tests):** Lossless `toBigIntMinor` conversions, `formatMinorToCurrency` (`PHP` centavos, signed deltas, `> Number.MAX_SAFE_INTEGER` values, currency symbol resolution), `parseMajorToMinor` float-trap prevention (`"19.99"`, `"0.29"`), `>2` decimal rejection (`"12.345"`), `-0.00` normalization (`Object.is(minor, 0)`), `allowZero`/`allowNegative` rules, `Number.MAX_SAFE_INTEGER` overflow guards, and `BigInt` addition/subtraction[cite: 2, 3].
- **`client.test.ts` (5 tests):** Bearer token injection, `FormData` multipart header preservation, `204 No Content` handling, structured `ApiClientError` normalization (validation row errors + offline `NETWORK_ERROR`), and `401` auto-logout isolation (`skipAuth: true` vs. authenticated endpoints)[cite: 2, 3].

---

## 4. Running Tests Inside Docker

### Prerequisites
Ensure the Docker Compose stack is running (`docker compose up -d`) and the `moneyshift_test` database exists inside the `db` container[cite: 2, 3]:

```bash
# Create moneyshift_test once (required again only after `docker compose down -v`)
docker compose exec db psql -U moneyshift -d moneyshift_db -tc "SELECT 1 FROM pg_database WHERE datname = 'moneyshift_test'" | grep -q 1 \
  || docker compose exec db psql -U moneyshift -d moneyshift_db -c "CREATE DATABASE moneyshift_test;"


# Backend: all unit + integration tests (38 tests) and TypeScript check
docker compose exec backend npm test
docker compose exec backend npm run typecheck

# Backend: run unit or integration suites independently
docker compose exec backend npm run test:unit
docker compose exec backend npm run test:integration

# Frontend: all unit tests (19 tests), TypeScript check, and production bundle check
docker compose exec frontend npm test
docker compose exec frontend npm run typecheck
docker compose exec frontend npm run build
