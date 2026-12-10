import { pool } from "../../config/db";
import { ForecastRecurringRule } from "../../domain/forecastEngine";
import { RecurrenceCadence } from "../../domain/recurrenceCalculator";

export interface ForecastDataSnapshot {
  liquidBalanceMinor: number;
  recurringRules: ForecastRecurringRule[];
  avgVariableEssentialMinor: number;
  avgVariableLuxuryMinor: number;
  historicalMonthsUsed: number;
}

export const forecastRepository = {
  async loadUserSnapshot(userId: string): Promise<ForecastDataSnapshot> {
    const [liquidRes, rulesRes, historyRes] = await Promise.all([
      pool.query<{ liquid_minor: string }>(
        `SELECT COALESCE(SUM(current_balance_minor), 0)::TEXT AS liquid_minor
         FROM accounts
         WHERE user_id = $1 AND is_liquid = TRUE`,
        [userId],
      ),
      pool.query<{
        id: string;
        type: "INCOME" | "EXPENSE";
        amount_minor: string;
        cadence: RecurrenceCadence;
        anchor_day: number;
        start_date: string;
        end_date: string | null;
        is_active: boolean;
      }>(
        `SELECT
           id,
           type,
           amount_minor::TEXT AS amount_minor,
           cadence,
           anchor_day,
           TO_CHAR(start_date, 'YYYY-MM-DD') AS start_date,
           TO_CHAR(end_date, 'YYYY-MM-DD') AS end_date,
           is_active
         FROM recurring_rules
         WHERE user_id = $1 AND is_active = TRUE`,
        [userId],
      ),
      // Compute rolling average over up to the 3 most recent months of non-recurring expenses
      pool.query<{
        month_key: string;
        essential_minor: string;
        luxury_minor: string;
      }>(
        `SELECT
           TO_CHAR(t.occurred_on, 'YYYY-MM') AS month_key,
           COALESCE(SUM(CASE WHEN c.spending_class = 'ESSENTIAL' THEN t.amount_minor ELSE 0 END), 0)::TEXT AS essential_minor,
           COALESCE(SUM(CASE WHEN c.spending_class = 'LUXURY' THEN t.amount_minor ELSE 0 END), 0)::TEXT AS luxury_minor
         FROM transactions t
         LEFT JOIN categories c ON c.id = t.category_id
         WHERE t.user_id = $1
           AND t.type = 'EXPENSE'
           AND t.recurring_rule_id IS NULL
         GROUP BY TO_CHAR(t.occurred_on, 'YYYY-MM')
         ORDER BY month_key DESC
         LIMIT 3`,
        [userId],
      ),
    ]);

    const historicalMonthsUsed = historyRes.rows.length;
    const totalEssential = historyRes.rows.reduce(
      (s, r) => s + Number(r.essential_minor),
      0,
    );
    const totalLuxury = historyRes.rows.reduce(
      (s, r) => s + Number(r.luxury_minor),
      0,
    );

    return {
      liquidBalanceMinor: Number(liquidRes.rows[0]?.liquid_minor ?? 0),
      recurringRules: rulesRes.rows.map((r) => ({
        id: r.id,
        type: r.type,
        amountMinor: Number(r.amount_minor),
        cadence: r.cadence,
        anchorDay: r.anchor_day,
        startDate: r.start_date,
        endDate: r.end_date,
        isActive: r.is_active,
      })),
      avgVariableEssentialMinor:
        historicalMonthsUsed > 0
          ? Math.round(totalEssential / historicalMonthsUsed)
          : 0,
      avgVariableLuxuryMinor:
        historicalMonthsUsed > 0
          ? Math.round(totalLuxury / historicalMonthsUsed)
          : 0,
      historicalMonthsUsed,
    };
  },
};
