import request from "supertest";
import { createApp } from "../../src/app";

export const app = createApp();

export interface RegisteredUser {
  token: string;
  user: {
    id: string;
    email: string;
    currency_code: string;
    created_at: string;
  };
}

export async function registerUser(
  email: string,
  password = "StrongPassword123!",
  currencyCode = "PHP",
): Promise<RegisteredUser> {
  const res = await request(app)
    .post("/api/v1/auth/register")
    .send({ email, password, currencyCode })
    .expect(201);

  return res.body as RegisteredUser;
}

export function authHeader(token: string): { Authorization: string } {
  return { Authorization: `Bearer ${token}` };
}

export async function createAccount(
  token: string,
  payload: {
    name: string;
    type: "CHECKING" | "SAVINGS" | "CASH" | "CREDIT";
    openingBalanceMinor: number;
    isLiquid?: boolean;
  },
) {
  const res = await request(app)
    .post("/api/v1/accounts")
    .set(authHeader(token))
    .send(payload)
    .expect(201);

  return res.body.account as {
    id: string;
    name: string;
    type: "CHECKING" | "SAVINGS" | "CASH" | "CREDIT";
    opening_balance_minor: number;
    current_balance_minor: number;
    is_liquid: boolean;
  };
}

export async function createCategory(
  token: string,
  payload: {
    name: string;
    kind: "INCOME" | "EXPENSE";
    spendingClass?: "ESSENTIAL" | "LUXURY" | null;
  },
) {
  const res = await request(app)
    .post("/api/v1/categories")
    .set(authHeader(token))
    .send(payload)
    .expect(201);

  return res.body.category as {
    id: string;
    name: string;
    kind: "INCOME" | "EXPENSE";
    spending_class: "ESSENTIAL" | "LUXURY" | null;
  };
}
