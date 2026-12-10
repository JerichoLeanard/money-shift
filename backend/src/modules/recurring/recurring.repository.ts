import { PoolClient } from "pg";
import { pool } from "../../config/db";
import { RecurrenceCadence } from "../../domain/recurrenceCalculator";

interface RecurringRuleDbRow {
  id: string;
  account_id: string;
  account_name: string;
  category_id: string;
  category_name: string;
  spending_class: "ESSENTIAL" | "LUXURY" | null;
  type: "INCOME" | "EXPENSE";
  amount_minor: string;
  description: string;
  cadence: RecurrenceCadence;
  anchor_day: number;
  start_date: string;
  end_date: string | null;
  is_active: boolean;
  created_at: Date;
}

export interface RecurringRuleDto {
  id: string;
  account_id: string;
  account_name: string;
  category_id: string;
  category_name: string;
  spending_class: "ESSENTIAL" | "LUXURY" | null;
  type: "INCOME" | "EXPENSE";
  amount_minor: number;
  description: string;
  cadence: RecurrenceCadence;
  anchor_day: number;
  start_date: string;
  end_date: string | null;
  is_active: boolean;
  created_at: Date;
}

export interface ActiveRuleRow {
  id: string;
  account_id: string;
  category_id: string;
  type: "INCOME" | "EXPENSE";
  amount_minor: number;
  description: string;
  cadence: RecurrenceCadence;
  anchor_day: number;
  start_date: string;
  end_date: string | null;
  is_active: boolean;
}

function toRecurringRuleDto(row: RecurringRuleDbRow): RecurringRuleDto {
  return {
    ...row,
    amount_minor: Number(row.amount_minor),
  };
}

const SELECT_RULE_WITH_JOINS = `
  SELECT
    r.id,
    r.account_id,
    a.name AS account_name,
    r.category_id,
    c.name AS category_name,
    c.spending_class,
    r.type,
    r.amount_minor::TEXT AS amount_minor,
    r.description,
    r.cadence,
    r.anchor_day,
    TO_CHAR(r.start_date, 'YYYY-MM-DD') AS start_date,
    TO_CHAR(r.end_date, 'YYYY-MM-DD') AS end_date,
    r.is_active,
    r.created_at
  FROM recurring_rules r
  JOIN accounts a ON a.id = r.account_id
  JOIN categories c ON c.id = r.category_id
`;

export const recurringRepository = {
  async listByUser(userId: string): Promise<RecurringRuleDto[]> {
    const result = await pool.query<RecurringRuleDbRow>(
      `${SELECT_RULE_WITH_JOINS}
       WHERE r.user_id = $1
       ORDER BY r.is_active DESC, r.type ASC, r.anchor_day ASC, r.description ASC`,
      [userId],
    );
    return result.rows.map(toRecurringRuleDto);
  },

  async findByIdAndUser(
    id: string,
    userId: string,
  ): Promise<RecurringRuleDto | null> {
    const result = await pool.query<RecurringRuleDbRow>(
      `${SELECT_RULE_WITH_JOINS}
       WHERE r.id = $1 AND r.user_id = $2`,
      [id, userId],
    );
    return result.rows[0] ? toRecurringRuleDto(result.rows[0]) : null;
  },

  async create(params: {
    userId: string;
    accountId: string;
    categoryId: string;
    type: "INCOME" | "EXPENSE";
    amountMinor: number;
    description: string;
    cadence: RecurrenceCadence;
    anchorDay: number;
    startDate: string;
    endDate: string | null;
  }): Promise<RecurringRuleDto> {
    const result = await pool.query<RecurringRuleDbRow>(
      `WITH inserted AS (
         INSERT INTO recurring_rules (
           user_id, account_id, category_id, type, amount_minor,
           description, cadence, anchor_day, start_date, end_date
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::date, $10::date)
         RETURNING *
       )
       SELECT
         i.id,
         i.account_id,
         a.name AS account_name,
         i.category_id,
         c.name AS category_name,
         c.spending_class,
         i.type,
         i.amount_minor::TEXT AS amount_minor,
         i.description,
         i.cadence,
         i.anchor_day,
         TO_CHAR(i.start_date, 'YYYY-MM-DD') AS start_date,
         TO_CHAR(i.end_date, 'YYYY-MM-DD') AS end_date,
         i.is_active,
         i.created_at
       FROM inserted i
       JOIN accounts a ON a.id = i.account_id
       JOIN categories c ON c.id = i.category_id`,
      [
        params.userId,
        params.accountId,
        params.categoryId,
        params.type,
        params.amountMinor,
        params.description,
        params.cadence,
        params.anchorDay,
        params.startDate,
        params.endDate,
      ],
    );
    return toRecurringRuleDto(result.rows[0]);
  },

  async update(params: {
    id: string;
    userId: string;
    amountMinor?: number;
    description?: string;
    anchorDay?: number;
    hasEndDate: boolean;
    endDate?: string | null;
    isActive?: boolean;
  }): Promise<RecurringRuleDto | null> {
    const result = await pool.query<RecurringRuleDbRow>(
      `WITH updated AS (
         UPDATE recurring_rules
         SET amount_minor = COALESCE($1, amount_minor),
             description = COALESCE($2, description),
             anchor_day = COALESCE($3, anchor_day),
             end_date = CASE WHEN $4::boolean THEN $5::date ELSE end_date END,
             is_active = COALESCE($6, is_active)
         WHERE id = $7 AND user_id = $8
         RETURNING *
       )
       SELECT
         u.id,
         u.account_id,
         a.name AS account_name,
         u.category_id,
         c.name AS category_name,
         c.spending_class,
         u.type,
         u.amount_minor::TEXT AS amount_minor,
         u.description,
         u.cadence,
         u.anchor_day,
         TO_CHAR(u.start_date, 'YYYY-MM-DD') AS start_date,
         TO_CHAR(u.end_date, 'YYYY-MM-DD') AS end_date,
         u.is_active,
         u.created_at
       FROM updated u
       JOIN accounts a ON a.id = u.account_id
       JOIN categories c ON c.id = u.category_id`,
      [
        params.amountMinor ?? null,
        params.description ?? null,
        params.anchorDay ?? null,
        params.hasEndDate,
        params.endDate ?? null,
        params.isActive ?? null,
        params.id,
        params.userId,
      ],
    );
    return result.rows[0] ? toRecurringRuleDto(result.rows[0]) : null;
  },

  async delete(id: string, userId: string): Promise<boolean> {
    const result = await pool.query(
      `DELETE FROM recurring_rules WHERE id = $1 AND user_id = $2`,
      [id, userId],
    );
    return (result.rowCount ?? 0) > 0;
  },

  async listActiveByUser(
    client: PoolClient,
    userId: string,
  ): Promise<ActiveRuleRow[]> {
    const result = await client.query<{
      id: string;
      account_id: string;
      category_id: string;
      type: "INCOME" | "EXPENSE";
      amount_minor: string;
      description: string;
      cadence: RecurrenceCadence;
      anchor_day: number;
      start_date: string;
      end_date: string | null;
      is_active: boolean;
    }>(
      `SELECT
         id,
         account_id,
         category_id,
         type,
         amount_minor::TEXT AS amount_minor,
         description,
         cadence,
         anchor_day,
         TO_CHAR(start_date, 'YYYY-MM-DD') AS start_date,
         TO_CHAR(end_date, 'YYYY-MM-DD') AS end_date,
         is_active
       FROM recurring_rules
       WHERE user_id = $1 AND is_active = TRUE
       ORDER BY id ASC`,
      [userId],
    );
    return result.rows.map((r) => ({
      ...r,
      amount_minor: Number(r.amount_minor),
    }));
  },

  async insertRecurringTransaction(
    client: PoolClient,
    params: {
      userId: string;
      accountId: string;
      categoryId: string;
      type: "INCOME" | "EXPENSE";
      amountMinor: number;
      merchantRaw: string;
      merchantNormalized: string;
      recurringRuleId: string;
      occurrenceDate: string;
    },
  ): Promise<boolean> {
    const result = await client.query(
      `INSERT INTO transactions (
         user_id, account_id, category_id, type, amount_minor,
         merchant_raw, merchant_normalized, occurred_on,
         recurring_rule_id, occurrence_date
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8::date, $9, $8::date)
       ON CONFLICT (recurring_rule_id, occurrence_date) WHERE recurring_rule_id IS NOT NULL
       DO NOTHING
       RETURNING id`,
      [
        params.userId,
        params.accountId,
        params.categoryId,
        params.type,
        params.amountMinor,
        params.merchantRaw,
        params.merchantNormalized,
        params.occurrenceDate,
        params.recurringRuleId,
      ],
    );
    return (result.rowCount ?? 0) > 0;
  },
};
