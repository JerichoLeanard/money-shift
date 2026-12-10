import { z } from "zod";

export const uuidParamSchema = z.object({
  id: z.string().uuid("Invalid resource ID format"),
});

export const createCategorySchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, "Category name is required")
      .max(80, "Category name must be at most 80 characters"),
    kind: z.enum(["INCOME", "EXPENSE"]),
    spendingClass: z
      .enum(["ESSENTIAL", "LUXURY"])
      .nullable()
      .optional()
      .default(null),
  })
  .superRefine((data, ctx) => {
    if (data.kind === "EXPENSE" && !data.spendingClass) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["spendingClass"],
        message:
          "EXPENSE categories must specify spendingClass ('ESSENTIAL' or 'LUXURY')",
      });
    }
    if (data.kind === "INCOME" && data.spendingClass !== null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["spendingClass"],
        message: "INCOME categories must not set spendingClass",
      });
    }
  });

export const createRuleSchema = z.object({
  matchKeyword: z
    .string()
    .trim()
    .min(1, "Keyword is required")
    .max(100, "Keyword must be at most 100 characters")
    .transform((val) => val.toUpperCase()),
  categoryId: z.string().uuid("Invalid categoryId"),
  priority: z.number().int().min(1).max(10000).default(100),
});

export type CreateCategoryInput = z.infer<typeof createCategorySchema>;
export type CreateRuleInput = z.infer<typeof createRuleSchema>;
