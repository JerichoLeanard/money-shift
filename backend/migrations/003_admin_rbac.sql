-- 003_admin_rbac.sql: Add RBAC role and account status to users

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS role TEXT NOT NULL DEFAULT 'USER'
    CHECK (role IN ('USER', 'ADMIN')),
  ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE;

CREATE INDEX IF NOT EXISTS idx_users_role_created
  ON users (role, created_at DESC);
