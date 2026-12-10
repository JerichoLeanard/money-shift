import { pool } from "../../config/db";

export interface AlertDto {
  id: string;
  type: "BUDGET_WARNING" | "BUDGET_EXCEEDED" | "NEGATIVE_RUNWAY" | "SYSTEM";
  severity: "INFO" | "WARNING" | "CRITICAL";
  message: string;
  context_key: string;
  is_read: boolean;
  created_at: Date;
}

export const alertsRepository = {
  async listByUser(userId: string): Promise<AlertDto[]> {
    const result = await pool.query<AlertDto>(
      `SELECT id, type, severity, message, context_key, is_read, created_at
       FROM alerts
       WHERE user_id = $1
       ORDER BY is_read ASC, created_at DESC`,
      [userId],
    );
    return result.rows;
  },

  async markAsRead(id: string, userId: string): Promise<AlertDto | null> {
    const result = await pool.query<AlertDto>(
      `UPDATE alerts
       SET is_read = TRUE
       WHERE id = $1 AND user_id = $2
       RETURNING id, type, severity, message, context_key, is_read, created_at`,
      [id, userId],
    );
    return result.rows[0] ?? null;
  },

  async createIfNotExists(params: {
    userId: string;
    type: AlertDto["type"];
    severity: AlertDto["severity"];
    message: string;
    contextKey: string;
  }): Promise<void> {
    await pool.query(
      `INSERT INTO alerts (user_id, type, severity, message, context_key)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (user_id, context_key) DO NOTHING`,
      [
        params.userId,
        params.type,
        params.severity,
        params.message,
        params.contextKey,
      ],
    );
  },
};
