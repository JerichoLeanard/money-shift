import { z } from "zod";

const monthsField = z.coerce
  .number()
  .int()
  .refine((n): n is 3 | 6 | 12 => n === 3 || n === 6 || n === 12, {
    message: "months must be 3, 6, or 12",
  })
  .default(6);

const startMonthField = z
  .string()
  .trim()
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/, "startMonth must be in YYYY-MM format")
  .optional();

export const baselineForecastQuerySchema = z.object({
  months: monthsField,
  startMonth: startMonthField,
});

export const simulateForecastSchema = z.object({
  months: monthsField,
  startMonth: startMonthField,
  luxuryReductionPct: z.number().min(0).max(100).default(0),
  oneTimePurchases: z
    .array(
      z.object({
        monthOffset: z.number().int().min(1).max(12),
        amountMinor: z
          .number()
          .int()
          .positive("Purchase amount must be greater than zero"),
        label: z.string().trim().min(1).max(120),
      }),
    )
    .default([]),
});

export type BaselineForecastQuery = z.infer<typeof baselineForecastQuerySchema>;
export type SimulateForecastInput = z.infer<typeof simulateForecastSchema>;
