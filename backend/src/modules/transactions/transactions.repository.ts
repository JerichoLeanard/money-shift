import { PoolClient } from "pg";
import { pool } from "../../config/db";
import { ListTransactionsQuery } from "./transactions.schema";

export type TransactionType =
  "INCOME" | "EXPENSE" | "TRANSFER_IN" | "TRANSFER_OUT";

interface TransactionDbRow {
  id: string;
  account_id: string;
  account_name: string;
  category_id: string | null;
  category_name: string | null;
  spending_class: "ESSENTIAL" | "LUXURY" | null;
  type: TransactionType;
  amount_minor: string;
  transfer_group_id: string | null;
  merchant_raw: string;
  merchant_normalized: string;
  occurred_on: string;
  recurring_rule_id: string | null;
  occurrence_date: string | null;
  created_at: Date;
}

export interface TransactionDto {
  id: string;
  account_id: string;
  account_name: string;
  category_id: string | null;
  category_name: string | null;
  spending_class: "ESSENTIAL" | "LUXURY" | null;
  type: TransactionType;
  amount_minor: number;
  transfer_group_id: string | null;
  merchant_raw: string;
  merchant_normalized: string;
  occurred_on: string;
  recurring_rule_id: string | null;
  occurrence_date: string | null;
  created_at: Date;
}

export interface RawTransactionRow {
  id: string;
  account_id: string;
  type: TransactionType;
  amount_minor: number;
  transfer_group_id: string | null;
}

export interface LockedAccountRow {
  id: string;
  name: string;
  current_balance_minor: number;
}

export interface RuleWithKind {
  id: string;
  matchKeyword: string;
  categoryId: string;
  categoryKind: "INCOME" | "EXPENSE";
  priority: number;
}

function toTransactionDto(row: TransactionDbRow): TransactionDto {
  return {
    ...row,
    amount_minor: Number(row.amount_minor),
  };
}

export const transactionsRepository = {
  async listByUser(
    userId: string,
    query: ListTransactionsQuery,
  ): Promise<{ transactions: TransactionDto[]; total: number }> {
    const conditions: string[] = ["t.user_id = $1"];
    const values: unknown[] = [userId];

    if (query.accountId) {
      values.push(query.accountId);
      conditions.push(`t.account_id = $${values.length}`);
    }
    if (query.categoryId) {
      values.push(query.categoryId);
      conditions.push(`t.category_id = $${values.length}`);
    }
    if (query.type) {
      values.push(query.type);
      conditions.push(`t.type = $${values.length}`);
    }
    if (query.from) {
      values.push(query.from);
      conditions.push(`t.occurred_on >= $${values.length}::date`);
    }
    if (query.to) {
      values.push(query.to);
      conditions.push(`t.occurred_on <= $${values.length}::date`);
    }

    const whereClause = conditions.join(" AND ");

    const countResult = await pool.query<{ total: string }>(
      `SELECT COUNT(*)::TEXT AS total
       FROM transactions t
       WHERE ${whereClause}`,
      values,
    );
    const total = Number(countResult.rows[0]?.total ?? 0);

    const offset = (query.page - 1) * query.limit;
    const listValues = [...values, query.limit, offset];

    const listResult = await pool.query<TransactionDbRow>(
      `SELECT
         t.id,
         t.account_id,
         a.name AS account_name,
         t.category_id,
         c.name AS category_name,
         c.spending_class,
         t.type,
         t.amount_minor::TEXT AS amount_minor,
         t.transfer_group_id,
         t.merchant_raw,
         t.merchant_normalized,
         TO_CHAR(t.occurred_on, 'YYYY-MM-DD') AS occurred_on,
         t.recurring_rule_id,
         TO_CHAR(t.occurrence_date, 'YYYY-MM-DD') AS occurrence_date,
         t.created_at
       FROM transactions t
       JOIN accounts a ON a.id = t.account_id
       LEFT JOIN categories c ON c.id = t.category_id
       WHERE ${whereClause}
       ORDER BY t.occurred_on DESC, t.created_at DESC
       LIMIT $${values.length + 1} OFFSET $${values.length + 2}`,
      listValues,
    );

    return {
      transactions: listResult.rows.map(toTransactionDto),
      total,
    };
  },

  /**
   * Locks all requested user-owned accounts in ascending UUID order
   * (ORDER BY id ASC FOR UPDATE) to prevent concurrent transfer deadlocks.
   */
  async lockAccountsForUpdate(
    client: PoolClient,
    userId: string,
    accountIds: string[],
  ): Promise<LockedAccountRow[]> {
    const uniqueIds = Array.from(new Set(accountIds));
    const result = await client.query<{
      id: string;
      name: string;
      current_balance_minor: string;
    }>(
      `SELECT id, name, current_balance_minor::TEXT AS current_balance_minor
       FROM accounts
       WHERE user_id = $1 AND id = ANY($2::uuid[])
       ORDER BY id ASC
       FOR UPDATE`,
      [userId, uniqueIds],
    );
    return result.rows.map((r) => ({
      id: r.id,
      name: r.name,
      current_balance_minor: Number(r.current_balance_minor),
    }));
  },

  async adjustAccountBalance(
    client: PoolClient,
    accountId: string,
    deltaMinor: number,
  ): Promise<number> {
    const result = await client.query<{ current_balance_minor: string }>(
      `UPDATE accounts
       SET current_balance_minor = current_balance_minor + $1
       WHERE id = $2
       RETURNING current_balance_minor::TEXT AS current_balance_minor`,
      [deltaMinor, accountId],
    );
    return Number(result.rows[0].current_balance_minor);
  },

  async findCategoryKind(
    client: PoolClient,
    categoryId: string,
    userId: string,
  ): Promise<"INCOME" | "EXPENSE" | null> {
    const result = await client.query<{ kind: "INCOME" | "EXPENSE" }>(
      `SELECT kind FROM categories WHERE id = $1 AND user_id = $2`,
      [categoryId, userId],
    );
    return result.rows[0]?.kind ?? null;
  },

  async listAutoCategorizationRules(
    client: PoolClient,
    userId: string,
  ): Promise<RuleWithKind[]> {
    const result = await client.query<{
      id: string;
      match_keyword: string;
      category_id: string;
      category_kind: "INCOME" | "EXPENSE";
      priority: number;
    }>(
      `SELECT r.id, r.match_keyword, r.category_id, c.kind AS category_kind, r.priority
       FROM categorization_rules r
       JOIN categories c ON c.id = r.category_id
       WHERE r.user_id = $1
       ORDER BY r.priority ASC, r.match_keyword ASC`,
      [userId],
    );

    return result.rows.map((r) => ({
      id: r.id,
      matchKeyword: r.match_keyword,
      categoryId: r.category_id,
      categoryKind: r.category_kind,
      priority: r.priority,
    }));
  },

  async insertTransaction(
    client: PoolClient,
    params: {
      userId: string;
      accountId: string;
      categoryId: string | null;
      type: TransactionType;
      amountMinor: number;
      transferGroupId?: string | null;
      merchantRaw: string;
      merchantNormalized: string;
      occurredOn: string;
    },
  ): Promise<TransactionDto> {
    const result = await client.query<TransactionDbRow>(
      `WITH inserted AS (
         INSERT INTO transactions (
           user_id, account_id, category_id, type, amount_minor,
           transfer_group_id, merchant_raw, merchant_normalized, occurred_on
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::date)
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
         i.transfer_group_id,
         i.merchant_raw,
         i.merchant_normalized,
         TO_CHAR(i.occurred_on, 'YYYY-MM-DD') AS occurred_on,
         i.recurring_rule_id,
         TO_CHAR(i.occurrence_date, 'YYYY-MM-DD') AS occurrence_date,
         i.created_at
       FROM inserted i
       JOIN accounts a ON a.id = i.account_id
       LEFT JOIN categories c ON c.id = i.category_id`,
      [
        params.userId,
        params.accountId,
        params.categoryId,
        params.type,
        params.amountMinor,
        params.transferGroupId ?? null,
        params.merchantRaw,
        params.merchantNormalized,
        params.occurredOn,
      ],
    );
    return toTransactionDto(result.rows[0]);
  },

  async insertCsvTransaction(
    client: PoolClient,
    params: {
      userId: string;
      accountId: string;
      categoryId: string | null;
      type: "INCOME" | "EXPENSE";
      amountMinor: number;
      merchantRaw: string;
      merchantNormalized: string;
      occurredOn: string;
      dedupeHash: string;
    },
  ): Promise<boolean> {
    const result = await client.query(
      `INSERT INTO transactions (
         user_id, account_id, category_id, type, amount_minor,
         merchant_raw, merchant_normalized, occurred_on, dedupe_hash
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8::date, $9)
       ON CONFLICT (account_id, dedupe_hash) WHERE dedupe_hash IS NOT NULL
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
        params.occurredOn,
        params.dedupeHash,
      ],
    );
    return (result.rowCount ?? 0) > 0;
  },

  async findByIdAndUser(
    client: PoolClient,
    id: string,
    userId: string,
  ): Promise<RawTransactionRow | null> {
    const result = await client.query<{
      id: string;
      account_id: string;
      type: TransactionType;
      amount_minor: string;
      transfer_group_id: string | null;
    }>(
      `SELECT id, account_id, type, amount_minor::TEXT AS amount_minor, transfer_group_id
       FROM transactions
       WHERE id = $1 AND user_id = $2`,
      [id, userId],
    );
    const row = result.rows[0];
    return row ? { ...row, amount_minor: Number(row.amount_minor) } : null;
  },

  async findByTransferGroup(
    client: PoolClient,
    transferGroupId: string,
    userId: string,
  ): Promise<RawTransactionRow[]> {
    const result = await client.query<{
      id: string;
      account_id: string;
      type: TransactionType;
      amount_minor: string;
      transfer_group_id: string | null;
    }>(
      `SELECT id, account_id, type, amount_minor::TEXT AS amount_minor, transfer_group_id
       FROM transactions
       WHERE transfer_group_id = $1 AND user_id = $2`,
      [transferGroupId, userId],
    );
    return result.rows.map((r) => ({
      ...r,
      amount_minor: Number(r.amount_minor),
    }));
  },

  async deleteById(
    client: PoolClient,
    id: string,
    userId: string,
  ): Promise<void> {
    await client.query(
      `DELETE FROM transactions WHERE id = $1 AND user_id = $2`,
      [id, userId],
    );
  },

  async deleteByTransferGroup(
    client: PoolClient,
    transferGroupId: string,
    userId: string,
  ): Promise<void> {
    await client.query(
      `DELETE FROM transactions WHERE transfer_group_id = $1 AND user_id = $2`,
      [transferGroupId, userId],
    );
  },
};
