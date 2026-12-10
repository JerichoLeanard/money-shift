import { pool } from "../../config/db";

export type AccountType = "CHECKING" | "SAVINGS" | "CASH" | "CREDIT";

interface AccountDbRow {
  id: string;
  user_id: string;
  name: string;
  type: AccountType;
  opening_balance_minor: string;
  current_balance_minor: string;
  is_liquid: boolean;
  created_at: Date;
}

export interface AccountDto {
  id: string;
  name: string;
  type: AccountType;
  opening_balance_minor: number;
  current_balance_minor: number;
  is_liquid: boolean;
  created_at: Date;
}

function toAccountDto(row: AccountDbRow): AccountDto {
  return {
    id: row.id,
    name: row.name,
    type: row.type,
    opening_balance_minor: Number(row.opening_balance_minor),
    current_balance_minor: Number(row.current_balance_minor),
    is_liquid: row.is_liquid,
    created_at: row.created_at,
  };
}

export const accountsRepository = {
  async listByUser(userId: string): Promise<AccountDto[]> {
    const result = await pool.query<AccountDbRow>(
      `SELECT id, user_id, name, type, opening_balance_minor, current_balance_minor, is_liquid, created_at
       FROM accounts
       WHERE user_id = $1
       ORDER BY created_at ASC, name ASC`,
      [userId],
    );
    return result.rows.map(toAccountDto);
  },

  async findByIdAndUser(
    id: string,
    userId: string,
  ): Promise<AccountDto | null> {
    const result = await pool.query<AccountDbRow>(
      `SELECT id, user_id, name, type, opening_balance_minor, current_balance_minor, is_liquid, created_at
       FROM accounts
       WHERE id = $1 AND user_id = $2`,
      [id, userId],
    );
    return result.rows[0] ? toAccountDto(result.rows[0]) : null;
  },

  async create(params: {
    userId: string;
    name: string;
    type: AccountType;
    openingBalanceMinor: number;
    isLiquid: boolean;
  }): Promise<AccountDto> {
    const result = await pool.query<AccountDbRow>(
      `INSERT INTO accounts (user_id, name, type, opening_balance_minor, current_balance_minor, is_liquid)
       VALUES ($1, $2, $3, $4, $4, $5)
       RETURNING id, user_id, name, type, opening_balance_minor, current_balance_minor, is_liquid, created_at`,
      [
        params.userId,
        params.name,
        params.type,
        params.openingBalanceMinor,
        params.isLiquid,
      ],
    );
    return toAccountDto(result.rows[0]);
  },

  async update(params: {
    id: string;
    userId: string;
    name?: string;
    isLiquid?: boolean;
  }): Promise<AccountDto | null> {
    const result = await pool.query<AccountDbRow>(
      `UPDATE accounts
       SET name = COALESCE($1, name),
           is_liquid = COALESCE($2, is_liquid)
       WHERE id = $3 AND user_id = $4
       RETURNING id, user_id, name, type, opening_balance_minor, current_balance_minor, is_liquid, created_at`,
      [params.name ?? null, params.isLiquid ?? null, params.id, params.userId],
    );
    return result.rows[0] ? toAccountDto(result.rows[0]) : null;
  },
};
