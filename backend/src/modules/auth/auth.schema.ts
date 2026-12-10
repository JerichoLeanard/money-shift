import { z } from "zod";

const emailField = z
  .string()
  .trim()
  .toLowerCase()
  .email("Must be a valid email address")
  .max(255);

export const registerSchema = z.object({
  email: emailField,
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .max(72, "Password must be at most 72 characters"),
  currencyCode: z
    .string()
    .trim()
    .toUpperCase()
    .regex(
      /^[A-Z]{3}$/,
      "Currency must be a 3-letter ISO-4217 code (e.g., PHP, USD)",
    )
    .default("PHP"),
});

export const loginSchema = z.object({
  email: emailField,
  password: z.string().min(1, "Password is required").max(72),
});

export const updateCurrencySchema = z.object({
  currencyCode: z
    .string()
    .trim()
    .toUpperCase()
    .regex(
      /^[A-Z]{3}$/,
      "Currency must be a 3-letter ISO-4217 code (e.g., PHP, USD)",
    ),
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type UpdateCurrencyInput = z.infer<typeof updateCurrencySchema>;
