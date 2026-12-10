import { z } from "zod";

export const accountTypeEnum = z.enum([
  "CHECKING",
  "SAVINGS",
  "CASH",
  "CREDIT",
]);

export const accountIdParamSchema = z.object({
  id: z.string().uuid("Invalid account ID format"),
});

export const createAccountSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Account name is required")
    .max(100, "Account name must be at most 100 characters"),
  type: accountTypeEnum,
  openingBalanceMinor: z
    .number()
    .int("Opening balance must be an integer in minor units (centavos)")
    .default(0),
  isLiquid: z.boolean().optional(),
});

export const updateAccountSchema = z
  .object({
    name: z.string().trim().min(1).max(100).optional(),
    isLiquid: z.boolean().optional(),
  })
  .refine((data) => data.name !== undefined || data.isLiquid !== undefined, {
    message: "Provide at least one field to update (name or isLiquid)",
  });

export type CreateAccountInput = z.infer<typeof createAccountSchema>;
export type UpdateAccountInput = z.infer<typeof updateAccountSchema>;
