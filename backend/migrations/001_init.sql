-- 001_init.sql: Money Shift core relational schema (PostgreSQL 16)

-- 1. Users
CREATE TABLE users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  currency_code CHAR(3) NOT NULL DEFAULT 'PHP',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_users_email_normalized CHECK (
    email = LOWER(TRIM(email)) AND POSITION('@' IN email) > 1
  ),
  CONSTRAINT chk_users_currency_iso CHECK (currency_code ~ '^[A-Z]{3}$')
);

-- 2. Financial Accounts (balances can be negative for credit/overdraft; stored in centavos)
CREATE TABLE accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (LENGTH(TRIM(name)) > 0),
  type TEXT NOT NULL CHECK (type IN ('CHECKING', 'SAVINGS', 'CASH', 'CREDIT')),
  opening_balance_minor BIGINT NOT NULL DEFAULT 0,
  current_balance_minor BIGINT NOT NULL DEFAULT 0,
  is_liquid BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Categories (EXPENSE requires ESSENTIAL/LUXURY; INCOME requires NULL spending_class)
CREATE TABLE categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (LENGTH(TRIM(name)) > 0),
  kind TEXT NOT NULL CHECK (kind IN ('INCOME', 'EXPENSE')),
  spending_class TEXT NULL CHECK (spending_class IN ('ESSENTIAL', 'LUXURY')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_categories_user_kind_name UNIQUE (user_id, kind, name),
  CONSTRAINT chk_categories_kind_spending_class CHECK (
    (kind = 'EXPENSE' AND spending_class IS NOT NULL)
    OR
    (kind = 'INCOME' AND spending_class IS NULL)
  )
);

-- 4. Keyword Auto-Categorization Rules (FR-10)
CREATE TABLE categorization_rules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  match_keyword TEXT NOT NULL CHECK (LENGTH(TRIM(match_keyword)) > 0),
  category_id UUID NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
  priority INT NOT NULL DEFAULT 100,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_categorization_rules_user_keyword UNIQUE (user_id, match_keyword)
);

-- 5. Recurring Income & Fixed Bill Rules (preserves anchor_day 1..31 for month-end clamping)
CREATE TABLE recurring_rules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  category_id UUID NOT NULL REFERENCES categories(id) ON DELETE RESTRICT,
  type TEXT NOT NULL CHECK (type IN ('INCOME', 'EXPENSE')),
  amount_minor BIGINT NOT NULL CHECK (amount_minor > 0),
  description TEXT NOT NULL CHECK (LENGTH(TRIM(description)) > 0),
  cadence TEXT NOT NULL CHECK (cadence IN ('WEEKLY', 'BIWEEKLY', 'MONTHLY')),
  anchor_day SMALLINT NOT NULL CHECK (anchor_day BETWEEN 1 AND 31),
  start_date DATE NOT NULL,
  end_date DATE NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_recurring_rules_date_range CHECK (end_date IS NULL OR end_date >= start_date)
);

-- 6. Transaction Ledger
CREATE TABLE transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  category_id UUID NULL REFERENCES categories(id) ON DELETE RESTRICT,
  type TEXT NOT NULL CHECK (type IN ('INCOME', 'EXPENSE', 'TRANSFER_IN', 'TRANSFER_OUT')),
  amount_minor BIGINT NOT NULL CHECK (amount_minor > 0),
  transfer_group_id UUID NULL,
  merchant_raw TEXT NOT NULL DEFAULT '',
  merchant_normalized TEXT NOT NULL DEFAULT '',
  occurred_on DATE NOT NULL,
  dedupe_hash TEXT NULL,
  recurring_rule_id UUID NULL REFERENCES recurring_rules(id) ON DELETE SET NULL,
  occurrence_date DATE NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_transactions_transfer_invariant CHECK (
    (type IN ('TRANSFER_IN', 'TRANSFER_OUT') AND category_id IS NULL AND transfer_group_id IS NOT NULL)
    OR
    (type IN ('INCOME', 'EXPENSE') AND transfer_group_id IS NULL)
  ),
  CONSTRAINT chk_transactions_recurring_pair CHECK (
    (recurring_rule_id IS NULL AND occurrence_date IS NULL)
    OR
    (recurring_rule_id IS NOT NULL AND occurrence_date IS NOT NULL)
  )
);

-- 7. Monthly Category Budget Caps
CREATE TABLE budget_caps (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  category_id UUID NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
  month_key CHAR(7) NOT NULL CHECK (month_key ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  limit_minor BIGINT NOT NULL CHECK (limit_minor > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_budget_caps_user_category_month UNIQUE (user_id, category_id, month_key)
);

-- 8. In-App Alert Center (FR-11)
CREATE TABLE alerts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type TEXT NOT NULL CHECK (type IN ('BUDGET_WARNING', 'BUDGET_EXCEEDED', 'NEGATIVE_RUNWAY', 'RECURRING_DUE')),
  severity TEXT NOT NULL CHECK (severity IN ('INFO', 'WARNING', 'CRITICAL')),
  message TEXT NOT NULL CHECK (LENGTH(TRIM(message)) > 0),
  context_key TEXT NOT NULL,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_alerts_user_context UNIQUE (user_id, context_key)
);

-- Partial Unique Indexes (CSV deduplication & recurring idempotency)
CREATE UNIQUE INDEX uq_transactions_account_dedupe
  ON transactions (account_id, dedupe_hash)
  WHERE dedupe_hash IS NOT NULL;

CREATE UNIQUE INDEX uq_transactions_recurring_occurrence
  ON transactions (recurring_rule_id, occurrence_date)
  WHERE recurring_rule_id IS NOT NULL;

-- Query Performance Indexes
CREATE INDEX idx_accounts_user_id ON accounts (user_id);
CREATE INDEX idx_categories_user_id ON categories (user_id);
CREATE INDEX idx_recurring_rules_user_active ON recurring_rules (user_id, is_active);
CREATE INDEX idx_budget_caps_user_month ON budget_caps (user_id, month_key);
CREATE INDEX idx_alerts_user_unread ON alerts (user_id, is_read, created_at DESC);
CREATE INDEX idx_transactions_user_occurred ON transactions (user_id, occurred_on DESC, created_at DESC);
CREATE INDEX idx_transactions_account_occurred ON transactions (account_id, occurred_on DESC);
CREATE INDEX idx_transactions_transfer_group
  ON transactions (transfer_group_id)
  WHERE transfer_group_id IS NOT NULL;
