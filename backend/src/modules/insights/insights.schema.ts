import { z } from "zod";

const monthKeyField = z
  .string()
  .trim()
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/, "month must be in YYYY-MM format");

export const monthlyInsightQuerySchema = z.object({
  month: monthKeyField.optional(),
});

export const refreshInsightBodySchema = z.object({
  monthKey: monthKeyField.optional(),
});

export type MonthlyInsightQuery = z.infer<typeof monthlyInsightQuerySchema>;
export type RefreshInsightBody = z.infer<typeof refreshInsightBodySchema>;
