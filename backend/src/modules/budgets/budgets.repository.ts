import { pool } from "../../config/db";

export interface BudgetCapDto {
  id: string;
  category_id: string;
  category_name: string;
  spending_class: "ESSENTIAL" | "LUXURY" | null;
  month_key: string;
  limit_minor: number;
}

export interface MonthlyCategorySpendRow {
  category_id: string | null;
  category_name: string;
  spending_class: "ESSENTIAL" | "LUXURY" | null;
  spent_minor: number;
  limit_minor: number | null;
}

export interface MonthlyTotalsRow {
  income_minor: number;
  essential_minor: number;
  luxury_minor: number;
  uncategorized_expense_minor: number;
}

function monthStartIso(monthKey: string): string {
  return `${monthKey}-01`;
}

export const budgetsRepository = {
  async upsertBudget(params: {
    userId: string;
    categoryId: string;
    monthKey: string;
    limitMinor: number;
  }): Promise<BudgetCapDto> {
    const result = await pool.query<{
      id: string;
      category_id: string;
      category_name: string;
      spending_class: "ESSENTIAL" | "LUXURY" | null;
      month_key: string;
      limit_minor: string;
    }>(
      `WITH upserted AS (
         INSERT INTO budget_caps (user_id, category_id, month_key, limit_minor)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (user_id, category_id, month_key)
         DO UPDATE SET limit_minor = EXCLUDED.limit_minor
         RETURNING id, category_id, month_key, limit_minor
       )
       SELECT
         u.id,
         u.category_id,
         c.name AS category_name,
         c.spending_class,
         u.month_key,
         u.limit_minor::TEXT AS limit_minor
       FROM upserted u
       JOIN categories c ON c.id = u.category_id`,
      [params.userId, params.categoryId, params.monthKey, params.limitMinor],
    );
    const row = result.rows[0];
    return { ...row, limit_minor: Number(row.limit_minor) };
  },

  async getMonthlyTotals(
    userId: string,
    monthKey: string,
  ): Promise<MonthlyTotalsRow> {
    const monthStart = monthStartIso(monthKey);
    const result = await pool.query<{
      income_minor: string;
      essential_minor: string;
      luxury_minor: string;
      uncategorized_expense_minor: string;
    }>(
      `SELECT
         COALESCE(SUM(CASE WHEN t.type = 'INCOME' THEN t.amount_minor ELSE 0 END), 0)::TEXT AS income_minor,
         COALESCE(SUM(CASE WHEN t.type = 'EXPENSE' AND c.spending_class = 'ESSENTIAL' THEN t.amount_minor ELSE 0 END), 0)::TEXT AS essential_minor,
         COALESCE(SUM(CASE WHEN t.type = 'EXPENSE' AND c.spending_class = 'LUXURY' THEN t.amount_minor ELSE 0 END), 0)::TEXT AS luxury_minor,
         COALESCE(SUM(CASE WHEN t.type = 'EXPENSE' AND t.category_id IS NULL THEN t.amount_minor ELSE 0 END), 0)::TEXT AS uncategorized_expense_minor
       FROM transactions t
       LEFT JOIN categories c ON c.id = t.category_id
       WHERE t.user_id = $1
         AND t.occurred_on >= $2::date
         AND t.occurred_on < ($2::date + INTERVAL '1 month')`,
      [userId, monthStart],
    );
    const row = result.rows[0];
    return {
      income_minor: Number(row.income_minor),
      essential_minor: Number(row.essential_minor),
      luxury_minor: Number(row.luxury_minor),
      uncategorized_expense_minor: Number(row.uncategorized_expense_minor),
    };
  },

  async getMonthlyCategoryBreakdown(
    userId: string,
    monthKey: string,
  ): Promise<MonthlyCategorySpendRow[]> {
    const monthStart = monthStartIso(monthKey);
    const result = await pool.query<{
      category_id: string | null;
      category_name: string;
      spending_class: "ESSENTIAL" | "LUXURY" | null;
      spent_minor: string;
      limit_minor: string | null;
    }>(
      `WITH spend AS (
         SELECT category_id, SUM(amount_minor)::BIGINT AS spent_minor
         FROM transactions
         WHERE user_id = $1
           AND type = 'EXPENSE'
           AND occurred_on >= $3::date
           AND occurred_on < ($3::date + INTERVAL '1 month')
         GROUP BY category_id
       ),
       caps AS (
         SELECT category_id, limit_minor
         FROM budget_caps
         WHERE user_id = $1 AND month_key = $2
       )
       SELECT
         COALESCE(s.category_id, b.category_id) AS category_id,
         COALESCE(c.name, 'Uncategorized') AS category_name,
         c.spending_class,
         COALESCE(s.spent_minor, 0)::TEXT AS spent_minor,
         b.limit_minor::TEXT AS limit_minor
       FROM spend s
       FULL OUTER JOIN caps b ON b.category_id = s.category_id
       LEFT JOIN categories c ON c.id = COALESCE(s.category_id, b.category_id)
       ORDER BY COALESCE(s.spent_minor, 0) DESC, category_name ASC`,
      [userId, monthKey, monthStart],
    );

    return result.rows.map((r) => ({
      category_id: r.category_id,
      category_name: r.category_name,
      spending_class: r.spending_class,
      spent_minor: Number(r.spent_minor),
      limit_minor: r.limit_minor !== null ? Number(r.limit_minor) : null,
    }));
  },
};
