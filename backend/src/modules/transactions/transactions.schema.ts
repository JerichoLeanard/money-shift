import { z } from "zod";
import { isValidIsoDate } from "../../domain/csvImport";

const isoDateField = z
  .string()
  .trim()
  .refine(isValidIsoDate, "Must be a valid calendar date in YYYY-MM-DD format");

export const transactionIdParamSchema = z.object({
  id: z.string().uuid("Invalid transaction ID format"),
});

export const listTransactionsQuerySchema = z.object({
  accountId: z.string().uuid("Invalid accountId").optional(),
  categoryId: z.string().uuid("Invalid categoryId").optional(),
  type: z.enum(["INCOME", "EXPENSE", "TRANSFER_IN", "TRANSFER_OUT"]).optional(),
  from: isoDateField.optional(),
  to: isoDateField.optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const createTransactionSchema = z.object({
  accountId: z.string().uuid("Invalid accountId"),
  categoryId: z
    .string()
    .uuid("Invalid categoryId")
    .nullable()
    .optional()
    .default(null),
  type: z.enum(["INCOME", "EXPENSE"]),
  amountMinor: z
    .number()
    .int("Amount must be an integer in minor units (centavos)")
    .positive("Amount must be greater than zero"),
  merchantRaw: z
    .string()
    .trim()
    .min(1, "Merchant or description is required")
    .max(200),
  occurredOn: isoDateField,
});

export const createTransferSchema = z
  .object({
    fromAccountId: z.string().uuid("Invalid fromAccountId"),
    toAccountId: z.string().uuid("Invalid toAccountId"),
    amountMinor: z
      .number()
      .int("Amount must be an integer in minor units (centavos)")
      .positive("Amount must be greater than zero"),
    occurredOn: isoDateField,
    note: z.string().trim().max(150).optional(),
  })
  .refine((data) => data.fromAccountId !== data.toAccountId, {
    path: ["toAccountId"],
    message: "Source and destination accounts must be different",
  });

export type ListTransactionsQuery = z.infer<typeof listTransactionsQuerySchema>;
export type CreateTransactionInput = z.infer<typeof createTransactionSchema>;
export type CreateTransferInput = z.infer<typeof createTransferSchema>;
