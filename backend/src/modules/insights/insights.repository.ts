import { pool } from "../../config/db";

export interface StructuredAdvicePayload {
  budgetHealth: string;
  incomeTrajectory: string;
  forecastInterpretation: string;
  actionableAdvice: string[];
}

export interface CachedInsightRow {
  id: string;
  user_id: string;
  month_key: string;
  data_hash: string;
  provider: string;
  model: string;
  payload_json: StructuredAdvicePayload;
  created_at: string;
  updated_at: string;
}

export const insightsRepository = {
  async findByUserAndMonth(
    userId: string,
    monthKey: string,
  ): Promise<CachedInsightRow | null> {
    const result = await pool.query<CachedInsightRow>(
      `SELECT id, user_id, month_key, data_hash, provider, model, payload_json, created_at, updated_at
       FROM ai_insights
       WHERE user_id = $1 AND month_key = $2`,
      [userId, monthKey],
    );
    return result.rows[0] ?? null;
  },

  async upsert(params: {
    userId: string;
    monthKey: string;
    dataHash: string;
    provider: string;
    model: string;
    payload: StructuredAdvicePayload;
  }): Promise<CachedInsightRow> {
    const result = await pool.query<CachedInsightRow>(
      `INSERT INTO ai_insights (user_id, month_key, data_hash, provider, model, payload_json)
       VALUES ($1, $2, $3, $4, $5, $6::jsonb)
       ON CONFLICT (user_id, month_key)
       DO UPDATE SET
         data_hash = EXCLUDED.data_hash,
         provider = EXCLUDED.provider,
         model = EXCLUDED.model,
         payload_json = EXCLUDED.payload_json,
         updated_at = NOW()
       RETURNING id, user_id, month_key, data_hash, provider, model, payload_json, created_at, updated_at`,
      [
        params.userId,
        params.monthKey,
        params.dataHash,
        params.provider,
        params.model,
        JSON.stringify(params.payload),
      ],
    );
    return result.rows[0];
  },
};
