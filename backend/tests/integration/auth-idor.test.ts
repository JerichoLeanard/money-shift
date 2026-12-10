import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  app,
  authHeader,
  createAccount,
  createCategory,
  registerUser,
} from "../helpers/apiFixtures";
import {
  closeTestDb,
  ensureTestDatabaseReady,
  resetTestDatabase,
} from "../helpers/testDb";

beforeAll(async () => {
  await ensureTestDatabaseReady();
});

beforeEach(async () => {
  await resetTestDatabase();
});

afterAll(async () => {
  await closeTestDb();
});

describe("Auth & Multi-Tenant IDOR Isolation (HTTP + PostgreSQL)", () => {
  it("reports healthy database connectivity on GET /api/v1/health", async () => {
    const res = await request(app).get("/api/v1/health").expect(200);

    expect(res.body).toMatchObject({
      status: "ok",
      service: "money-shift-api",
      database: "connected",
    });
  });

  it("registers, normalizes email, blocks duplicates (409), logs in, and updates currency", async () => {
    const reg = await request(app)
      .post("/api/v1/auth/register")
      .send({
        email: "  Alice.Dev@Example.COM ",
        password: "StrongPassword123!",
      })
      .expect(201);

    expect(reg.body.token).toEqual(expect.any(String));
    expect(reg.body.user).toMatchObject({
      email: "alice.dev@example.com",
      currency_code: "PHP",
    });

    // Duplicate registration with differing case must conflict (409)
    await request(app)
      .post("/api/v1/auth/register")
      .send({
        email: "alice.dev@example.com",
        password: "AnotherPassword123!",
      })
      .expect(409);

    // Wrong password returns 401
    await request(app)
      .post("/api/v1/auth/login")
      .send({
        email: "alice.dev@example.com",
        password: "WrongPassword999!",
      })
      .expect(401);

    // Valid login + /me + PATCH /currency
    const login = await request(app)
      .post("/api/v1/auth/login")
      .send({
        email: "ALICE.DEV@example.com",
        password: "StrongPassword123!",
      })
      .expect(200);

    const me = await request(app)
      .get("/api/v1/auth/me")
      .set(authHeader(login.body.token))
      .expect(200);
    expect(me.body.user.id).toBe(reg.body.user.id);

    const updated = await request(app)
      .patch("/api/v1/auth/currency")
      .set(authHeader(login.body.token))
      .send({ currencyCode: "usd" })
      .expect(200);
    expect(updated.body.user.currency_code).toBe("USD");
  });

  it("rejects unauthenticated requests with 401", async () => {
    await request(app).get("/api/v1/auth/me").expect(401);
    await request(app).get("/api/v1/accounts").expect(401);
    await request(app).get("/api/v1/transactions").expect(401);
  });

  it("enforces strict tenant isolation (404) when User B targets User A resources", async () => {
    const userA = await registerUser("user-a@example.com");
    const userB = await registerUser("user-b@example.com");

    const accountA = await createAccount(userA.token, {
      name: "Alice BPI",
      type: "CHECKING",
      openingBalanceMinor: 500000,
    });
    const categoryA = await createCategory(userA.token, {
      name: "Groceries",
      kind: "EXPENSE",
      spendingClass: "ESSENTIAL",
    });

    const txRes = await request(app)
      .post("/api/v1/transactions")
      .set(authHeader(userA.token))
      .send({
        accountId: accountA.id,
        categoryId: categoryA.id,
        type: "EXPENSE",
        amountMinor: 12500,
        merchantRaw: "Puregold",
        occurredOn: "2026-05-10",
      })
      .expect(201);
    const txIdA = txRes.body.transaction.id as string;

    // User B sees empty lists
    const bAccounts = await request(app)
      .get("/api/v1/accounts")
      .set(authHeader(userB.token))
      .expect(200);
    expect(bAccounts.body.accounts).toEqual([]);

    // User B gets 404 (not 403, avoiding UUID existence leaks) on all mutations against User A's IDs
    await request(app)
      .patch(`/api/v1/accounts/${accountA.id}`)
      .set(authHeader(userB.token))
      .send({ name: "Hijacked" })
      .expect(404);

    await request(app)
      .post("/api/v1/transactions")
      .set(authHeader(userB.token))
      .send({
        accountId: accountA.id,
        type: "EXPENSE",
        amountMinor: 1000,
        merchantRaw: "Unauthorized Spend",
        occurredOn: "2026-05-10",
      })
      .expect(404);

    await request(app)
      .post("/api/v1/categorization-rules")
      .set(authHeader(userB.token))
      .send({
        matchKeyword: "PUREGOLD",
        categoryId: categoryA.id,
        priority: 10,
      })
      .expect(404);

    await request(app)
      .delete(`/api/v1/transactions/${txIdA}`)
      .set(authHeader(userB.token))
      .expect(404);
  });
});
