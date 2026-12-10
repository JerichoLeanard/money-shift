-- Phase 8: Targeted composite and covering partial indexes verified via EXPLAIN ANALYZE

-- Accelerates filtered ledger queries by transaction type (INCOME/EXPENSE/TRANSFER_*) and date
CREATE INDEX IF NOT EXISTS idx_transactions_user_type_occurred
  ON transactions (user_id, type, occurred_on DESC, created_at DESC);

-- Partial covering index for non-recurring expense aggregations in monthly analytics & forecasting
CREATE INDEX IF NOT EXISTS idx_transactions_forecast_variable
  ON transactions (user_id, occurred_on DESC, category_id)
  INCLUDE (amount_minor)
  WHERE type = 'EXPENSE' AND recurring_rule_id IS NULL;
