# Money Shift — Database Documentation (Phase 4)

## Engine & Monetary Representation
- **Database:** PostgreSQL 16 (`postgres:16-alpine` in Docker Compose).
- **Monetary Precision (NFR-01):** Every monetary column (`*_minor`) uses `BIGINT` minor units (PHP centavos, where `15050` = `PHP 150.50`). Floating-point types (`FLOAT`, `DOUBLE PRECISION`) are prohibited.
- **Primary Keys:** UUIDs generated natively via `gen_random_uuid()`.

## Entity-Relationship Overview
```text
users (1) ──────┬──── (*) accounts (1) ──────────┐
                ├──── (*) categories (1) ────────┼──── (*) transactions
                ├──── (*) categorization_rules   │         ▲
                ├──── (*) recurring_rules (1) ───┴─────────┘ (nullable FK)
                ├──── (*) budget_caps
                └──── (*) alerts
```

## Tables & Foreign Key Delete Policies
| Table | Purpose | Key Foreign-Key Policies |
| :--- | :--- | :--- |
| `users` | Auth accounts and base ISO-4217 currency (`PHP`). | Root owner table. |
| `accounts` | Checking, Savings, Cash, and Credit accounts with `is_liquid` forecast flag. | `user_id` → `ON DELETE CASCADE`. |
| `categories` | User-defined Income and Essential/Luxury Expense classifications. | `user_id` → `ON DELETE CASCADE`. |
| `categorization_rules` | Keyword-to-category mappings evaluated by priority (FR-10). | `category_id` → `ON DELETE CASCADE`. |
| `recurring_rules` | Scheduled bills/paychecks storing `anchor_day` (1–31) for month-end clamping. | `category_id` → `ON DELETE RESTRICT`. |
| `transactions` | Immutable-style ledger for income, expenses, and two-leg internal transfers. | `category_id` → `ON DELETE RESTRICT`; `recurring_rule_id` → `ON DELETE SET NULL`. |
| `budget_caps` | Monthly (`YYYY-MM`) spending limits per category. | `category_id` → `ON DELETE CASCADE`. |
| `alerts` | In-app notifications deduplicated by `(user_id, context_key)`. | `user_id` → `ON DELETE CASCADE`. |
| `schema_migrations` | Internal table tracking applied `.sql` filenames. | Managed by `backend/src/db/migrate.ts`. |

## Database-Enforced Invariants
1. **Strict Positive Transaction Magnitudes:** `transactions.amount_minor > 0` and `recurring_rules.amount_minor > 0`; flow direction is encoded in `type`. Account balances may be negative for credit/overdraft accounts.
2. **Category Class Integrity:** `EXPENSE` categories require `spending_class IN ('ESSENTIAL', 'LUXURY')`; `INCOME` categories require `spending_class IS NULL`.
3. **Transfer Integrity:** `TRANSFER_IN` and `TRANSFER_OUT` rows require `category_id IS NULL` and a non-null `transfer_group_id`; `INCOME` and `EXPENSE` rows require `transfer_group_id IS NULL`.
4. **Recurring Pair Integrity:** `recurring_rule_id` and `occurrence_date` must either both be `NULL` or both be non-null.
5. **Partial Unique Indexes:**
   - `uq_transactions_account_dedupe` on `(account_id, dedupe_hash) WHERE dedupe_hash IS NOT NULL` prevents duplicate CSV imports without indexing manual entries.
   - `uq_transactions_recurring_occurrence` on `(recurring_rule_id, occurrence_date) WHERE recurring_rule_id IS NOT NULL` enforces idempotent recurring bill materialization.

## Operations (Run Inside Docker)
```bash
# Apply pending SQL migrations (idempotent)
docker compose exec backend npm run db:migrate

# Seed development dataset (idempotent)
docker compose exec backend npm run db:seed

# Full clean database reset
docker compose down -v
docker compose up -d
docker compose exec backend npm run db:migrate
docker compose exec backend npm run db:seed
```
