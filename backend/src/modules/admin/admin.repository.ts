import { pool } from "../../config/db";

export interface AdminSystemStats {
  totalUsers: number;
  activeUsers: number;
  adminUsers: number;
  totalAccounts: number;
  totalTransactions: number;
  activeRecurringRules: number;
  unreadAlerts: number;
  aiInsightsGenerated: number;
}

export interface AdminUserRow {
  id: string;
  email: string;
  role: "USER" | "ADMIN";
  currency_code: string;
  is_active: boolean;
  created_at: string;
  account_count: number;
  transaction_count: number;
  active_recurring_count: number;
}

export const adminRepository = {
  async getSystemStats(): Promise<AdminSystemStats> {
    const result = await pool.query<{
      total_users: string;
      active_users: string;
      admin_users: string;
      total_accounts: string;
      total_transactions: string;
      active_recurring_rules: string;
      unread_alerts: string;
    }>(`
      SELECT
        (SELECT COUNT(*) FROM users)::TEXT AS total_users,
        (SELECT COUNT(*) FROM users WHERE is_active = TRUE)::TEXT AS active_users,
        (SELECT COUNT(*) FROM users WHERE role = 'ADMIN')::TEXT AS admin_users,
        (SELECT COUNT(*) FROM accounts)::TEXT AS total_accounts,
        (SELECT COUNT(*) FROM transactions)::TEXT AS total_transactions,
        (SELECT COUNT(*) FROM recurring_rules WHERE is_active = TRUE)::TEXT AS active_recurring_rules,
        (SELECT COUNT(*) FROM alerts WHERE is_read = FALSE)::TEXT AS unread_alerts
    `);

    let aiInsightsGenerated = 0;
    const aiTableCheck = await pool.query<{ exists: boolean }>(
      `SELECT to_regclass('public.ai_insights') IS NOT NULL AS exists`,
    );
    if (aiTableCheck.rows[0]?.exists) {
      const aiCount = await pool.query<{ count: string }>(
        `SELECT COUNT(*)::TEXT AS count FROM ai_insights`,
      );
      aiInsightsGenerated = Number(aiCount.rows[0]?.count ?? 0);
    }

    const row = result.rows[0];
    return {
      totalUsers: Number(row.total_users),
      activeUsers: Number(row.active_users),
      adminUsers: Number(row.admin_users),
      totalAccounts: Number(row.total_accounts),
      totalTransactions: Number(row.total_transactions),
      activeRecurringRules: Number(row.active_recurring_rules),
      unreadAlerts: Number(row.unread_alerts),
      aiInsightsGenerated,
    };
  },

  async listUsers(): Promise<AdminUserRow[]> {
    const result = await pool.query<{
      id: string;
      email: string;
      role: "USER" | "ADMIN";
      currency_code: string;
      is_active: boolean;
      created_at: string;
      account_count: string;
      transaction_count: string;
      active_recurring_count: string;
    }>(`
      SELECT
        u.id,
        u.email,
        u.role,
        u.currency_code,
        u.is_active,
        u.created_at,
        COUNT(DISTINCT a.id)::TEXT AS account_count,
        COUNT(DISTINCT t.id)::TEXT AS transaction_count,
        COUNT(DISTINCT r.id) FILTER (WHERE r.is_active = TRUE)::TEXT AS active_recurring_count
      FROM users u
      LEFT JOIN accounts a ON a.user_id = u.id
      LEFT JOIN transactions t ON t.user_id = u.id
      LEFT JOIN recurring_rules r ON r.user_id = u.id
      GROUP BY u.id
      ORDER BY u.created_at DESC
    `);

    return result.rows.map((r) => ({
      ...r,
      account_count: Number(r.account_count),
      transaction_count: Number(r.transaction_count),
      active_recurring_count: Number(r.active_recurring_count),
    }));
  },

  async updateUserStatus(
    userId: string,
    isActive: boolean,
  ): Promise<{
    id: string;
    email: string;
    role: "USER" | "ADMIN";
    is_active: boolean;
  } | null> {
    const result = await pool.query<{
      id: string;
      email: string;
      role: "USER" | "ADMIN";
      is_active: boolean;
    }>(
      `UPDATE users
       SET is_active = $2
       WHERE id = $1
       RETURNING id, email, role, is_active`,
      [userId, isActive],
    );
    return result.rows[0] ?? null;
  },
};
