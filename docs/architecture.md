# Money Shift — System Architecture & Database ERD (Phase 2)

## Layered Modular Monolith
```text
HTTP Request
  -> Route & Middleware (JWT Auth, Zod DTO Validation)
  -> Controller (Extracts request input, maps HTTP status)
  -> Service (Enforces ownership, orchestrates PostgreSQL ACID transactions)
  -> Pure Domain Core (src/domain/: forecastEngine, recurrenceCalculator, csvDedupe)
  -> Repository (Parameterized SQL via pg Pool)
```

## Core Database Tables (PostgreSQL 16)
1. `users` (`id`, `email`, `password_hash`, `currency_code`)
2. `accounts` (`id`, `user_id`, `name`, `type`, `opening_balance_minor`, `current_balance_minor`, `is_liquid`)
3. `categories` (`id`, `user_id`, `name`, `kind`, `spending_class`)
4. `transactions` (`id`, `user_id`, `account_id`, `category_id`, `type`, `amount_minor`, `transfer_group_id`, `merchant_raw`, `merchant_normalized`, `occurred_on`, `dedupe_hash`, `recurring_rule_id`, `occurrence_date`)
5. `categorization_rules` (`id`, `user_id`, `match_keyword`, `category_id`, `priority`)
6. `recurring_rules` (`id`, `user_id`, `account_id`, `category_id`, `type`, `amount_minor`, `description`, `cadence`, `anchor_day`, `start_date`, `end_date`, `is_active`)
7. `budget_caps` (`id`, `user_id`, `category_id`, `month_key`, `limit_minor`)
8. `alerts` (`id`, `user_id`, `type`, `severity`, `message`, `context_key`, `is_read`, `created_at`)

## Key Integrity Invariants
- Transfer rows (`TRANSFER_IN` / `TRANSFER_OUT`) require `category_id IS NULL` and share a `transfer_group_id`.
- Multi-account transfers lock account rows in deterministic ascending UUID order (`ORDER BY id ASC FOR UPDATE`) to prevent deadlocks.
- Partial unique indexes enforce CSV deduplication `(account_id, dedupe_hash)` and recurring idempotency `(recurring_rule_id, occurrence_date)`.
