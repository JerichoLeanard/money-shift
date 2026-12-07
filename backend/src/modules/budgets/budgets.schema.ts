import { z } from "zod";

const monthKeyField = z
  .string()
  .trim()
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/, "monthKey must be in YYYY-MM format");

export const upsertBudgetSchema = z.object({
  categoryId: z.string().uuid("Invalid categoryId"),
  monthKey: monthKeyField,
  limitMinor: z
    .number()
    .int("Limit must be an integer in minor units (centavos)")
    .positive("Limit must be greater than zero"),
});

export const monthlyAnalyticsQuerySchema = z.object({
  month: monthKeyField.optional(),
});

export type UpsertBudgetInput = z.infer<typeof upsertBudgetSchema>;
export type MonthlyAnalyticsQuery = z.infer<typeof monthlyAnalyticsQuerySchema>;
