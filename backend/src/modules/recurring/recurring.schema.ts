import { z } from "zod";
import { isValidIsoDate } from "../../domain/csvImport";

const isoDateField = z
  .string()
  .trim()
  .refine(isValidIsoDate, "Must be a valid calendar date in YYYY-MM-DD format");

export const recurringIdParamSchema = z.object({
  id: z.string().uuid("Invalid recurring rule ID format"),
});

export const createRecurringRuleSchema = z
  .object({
    accountId: z.string().uuid("Invalid accountId"),
    categoryId: z.string().uuid("Invalid categoryId"),
    type: z.enum(["INCOME", "EXPENSE"]),
    amountMinor: z
      .number()
      .int("Amount must be an integer in minor units (centavos)")
      .positive("Amount must be greater than zero"),
    description: z.string().trim().min(1, "Description is required").max(150),
    cadence: z.enum(["WEEKLY", "BIWEEKLY", "MONTHLY"]),
    anchorDay: z
      .number()
      .int("Anchor day must be an integer between 1 and 31")
      .min(1)
      .max(31),
    startDate: isoDateField,
    endDate: isoDateField.nullable().optional().default(null),
  })
  .refine((data) => !data.endDate || data.endDate >= data.startDate, {
    path: ["endDate"],
    message: "endDate must be on or after startDate",
  });

export const updateRecurringRuleSchema = z
  .object({
    amountMinor: z.number().int().positive().optional(),
    description: z.string().trim().min(1).max(150).optional(),
    anchorDay: z.number().int().min(1).max(31).optional(),
    endDate: isoDateField.nullable().optional(),
    isActive: z.boolean().optional(),
  })
  .refine(
    (data) =>
      data.amountMinor !== undefined ||
      data.description !== undefined ||
      data.anchorDay !== undefined ||
      data.endDate !== undefined ||
      data.isActive !== undefined,
    {
      message: "Provide at least one field to update",
    },
  );

export const materializeRecurringSchema = z
  .object({
    upToDate: isoDateField.optional(),
  })
  .optional()
  .default({});

export type CreateRecurringRuleInput = z.infer<
  typeof createRecurringRuleSchema
>;
export type UpdateRecurringRuleInput = z.infer<
  typeof updateRecurringRuleSchema
>;
export type MaterializeRecurringInput = z.infer<
  typeof materializeRecurringSchema
>;
