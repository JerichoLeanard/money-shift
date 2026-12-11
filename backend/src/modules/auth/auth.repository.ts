import { pool } from "../../config/db";

export interface UserRecord {
  id: string;
  email: string;
  password_hash: string;
  role: "USER" | "ADMIN";
  currency_code: string;
  is_active: boolean;
  created_at: Date;
}

export type PublicUserRecord = Omit<UserRecord, "password_hash">;

export const authRepository = {
  async findByEmail(email: string): Promise<UserRecord | null> {
    const result = await pool.query<UserRecord>(
      `SELECT id, email, password_hash, role, currency_code, is_active, created_at
       FROM users
       WHERE email = $1`,
      [email],
    );
    return result.rows[0] ?? null;
  },

  async findById(id: string): Promise<PublicUserRecord | null> {
    const result = await pool.query<PublicUserRecord>(
      `SELECT id, email, role, currency_code, is_active, created_at
       FROM users
       WHERE id = $1`,
      [id],
    );
    return result.rows[0] ?? null;
  },

  async createUser(params: {
    email: string;
    passwordHash: string;
    currencyCode: string;
  }): Promise<PublicUserRecord> {
    const result = await pool.query<PublicUserRecord>(
      `INSERT INTO users (email, password_hash, currency_code)
       VALUES ($1, $2, $3)
       RETURNING id, email, role, currency_code, is_active, created_at`,
      [params.email, params.passwordHash, params.currencyCode],
    );
    return result.rows[0];
  },

  async updateCurrency(
    userId: string,
    currencyCode: string,
  ): Promise<PublicUserRecord | null> {
    const result = await pool.query<PublicUserRecord>(
      `UPDATE users
       SET currency_code = $1
       WHERE id = $2
       RETURNING id, email, role, currency_code, is_active, created_at`,
      [currencyCode, userId],
    );
    return result.rows[0] ?? null;
  },
};
