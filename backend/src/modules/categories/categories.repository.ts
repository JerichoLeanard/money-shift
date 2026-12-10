import { pool } from "../../config/db";

export interface CategoryDto {
  id: string;
  name: string;
  kind: "INCOME" | "EXPENSE";
  spending_class: "ESSENTIAL" | "LUXURY" | null;
  created_at: Date;
}

export interface CategorizationRuleDto {
  id: string;
  match_keyword: string;
  category_id: string;
  category_name: string;
  priority: number;
  created_at: Date;
}

export const categoriesRepository = {
  async listCategoriesByUser(userId: string): Promise<CategoryDto[]> {
    const result = await pool.query<CategoryDto>(
      `SELECT id, name, kind, spending_class, created_at
       FROM categories
       WHERE user_id = $1
       ORDER BY kind ASC, spending_class ASC NULLS FIRST, name ASC`,
      [userId],
    );
    return result.rows;
  },

  async findCategoryByIdAndUser(
    id: string,
    userId: string,
  ): Promise<CategoryDto | null> {
    const result = await pool.query<CategoryDto>(
      `SELECT id, name, kind, spending_class, created_at
       FROM categories
       WHERE id = $1 AND user_id = $2`,
      [id, userId],
    );
    return result.rows[0] ?? null;
  },

  async createCategory(params: {
    userId: string;
    name: string;
    kind: "INCOME" | "EXPENSE";
    spendingClass: "ESSENTIAL" | "LUXURY" | null;
  }): Promise<CategoryDto> {
    const result = await pool.query<CategoryDto>(
      `INSERT INTO categories (user_id, name, kind, spending_class)
       VALUES ($1, $2, $3, $4)
       RETURNING id, name, kind, spending_class, created_at`,
      [params.userId, params.name, params.kind, params.spendingClass],
    );
    return result.rows[0];
  },

  async deleteCategory(id: string, userId: string): Promise<boolean> {
    const result = await pool.query(
      `DELETE FROM categories
       WHERE id = $1 AND user_id = $2`,
      [id, userId],
    );
    return (result.rowCount ?? 0) > 0;
  },

  async listRulesByUser(userId: string): Promise<CategorizationRuleDto[]> {
    const result = await pool.query<CategorizationRuleDto>(
      `SELECT r.id, r.match_keyword, r.category_id, c.name AS category_name, r.priority, r.created_at
       FROM categorization_rules r
       JOIN categories c ON c.id = r.category_id
       WHERE r.user_id = $1
       ORDER BY r.priority ASC, r.match_keyword ASC`,
      [userId],
    );
    return result.rows;
  },

  async createRule(params: {
    userId: string;
    matchKeyword: string;
    categoryId: string;
    priority: number;
  }): Promise<CategorizationRuleDto> {
    const result = await pool.query<CategorizationRuleDto>(
      `WITH inserted AS (
         INSERT INTO categorization_rules (user_id, match_keyword, category_id, priority)
         VALUES ($1, $2, $3, $4)
         RETURNING id, match_keyword, category_id, priority, created_at
       )
       SELECT i.id, i.match_keyword, i.category_id, c.name AS category_name, i.priority, i.created_at
       FROM inserted i
       JOIN categories c ON c.id = i.category_id`,
      [params.userId, params.matchKeyword, params.categoryId, params.priority],
    );
    return result.rows[0];
  },

  async deleteRule(id: string, userId: string): Promise<boolean> {
    const result = await pool.query(
      `DELETE FROM categorization_rules
       WHERE id = $1 AND user_id = $2`,
      [id, userId],
    );
    return (result.rowCount ?? 0) > 0;
  },
};
