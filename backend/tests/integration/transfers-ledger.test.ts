import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { pool } from "../../src/config/db";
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

describe("Ledger Transactions & Atomic Paired Transfers (HTTP + PostgreSQL)", () => {
  it("auto-categorizes uncategorized transactions by keyword priority and blocks deleting referenced categories (409)", async () => {
    const { token } = await registerUser("ledger@example.com");
    const checking = await createAccount(token, {
      name: "BPI Checking",
      type: "CHECKING",
      openingBalanceMinor: 1000000,
    });
    const transport = await createCategory(token, {
      name: "Transport",
      kind: "EXPENSE",
      spendingClass: "ESSENTIAL",
    });
    const dining = await createCategory(token, {
      name: "Dining Out",
      kind: "EXPENSE",
      spendingClass: "LUXURY",
    });

    await request(app)
      .post("/api/v1/categorization-rules")
      .set(authHeader(token))
      .send({ matchKeyword: "grab", categoryId: transport.id, priority: 20 })
      .expect(201);

    await request(app)
      .post("/api/v1/categorization-rules")
      .set(authHeader(token))
      .send({ matchKeyword: "grabfood", categoryId: dining.id, priority: 5 })
      .expect(201);

    const created = await request(app)
      .post("/api/v1/transactions")
      .set(authHeader(token))
      .send({
        accountId: checking.id,
        type: "EXPENSE",
        amountMinor: 35050,
        merchantRaw: "  GrabFood   BGC ",
        occurredOn: "2026-05-12",
      })
      .expect(201);

    expect(created.body.transaction.category_id).toBe(dining.id);
    expect(created.body.transaction.category_name).toBe("Dining Out");
    expect(created.body.accountBalanceMinor).toBe(964950);

    // PostgreSQL ON DELETE RESTRICT must block deleting Dining Out while a transaction references it
    await request(app)
      .delete(`/api/v1/categories/${dining.id}`)
      .set(authHeader(token))
      .expect(409);
  });

  it("creates atomic two-leg paired transfers with NULL category_id and blocks invalid transfer targets", async () => {
    const userA = await registerUser("transfer-a@example.com");
    const userB = await registerUser("transfer-b@example.com");

    const checking = await createAccount(userA.token, {
      name: "BPI Checking",
      type: "CHECKING",
      openingBalanceMinor: 2000000,
    });
    const savings = await createAccount(userA.token, {
      name: "Maya Savings",
      type: "SAVINGS",
      openingBalanceMinor: 500000,
    });
    const userBAccount = await createAccount(userB.token, {
      name: "Bob Checking",
      type: "CHECKING",
      openingBalanceMinor: 1000000,
    });

    // Same-account transfer rejected by Zod (400)
    await request(app)
      .post("/api/v1/transactions/transfer")
      .set(authHeader(userA.token))
      .send({
        fromAccountId: checking.id,
        toAccountId: checking.id,
        amountMinor: 10000,
        occurredOn: "2026-05-15",
      })
      .expect(400);

    // Cross-user destination account rejected as 404
    await request(app)
      .post("/api/v1/transactions/transfer")
      .set(authHeader(userA.token))
      .send({
        fromAccountId: checking.id,
        toAccountId: userBAccount.id,
        amountMinor: 10000,
        occurredOn: "2026-05-15",
      })
      .expect(404);

    // Valid paired transfer
    const transfer = await request(app)
      .post("/api/v1/transactions/transfer")
      .set(authHeader(userA.token))
      .send({
        fromAccountId: checking.id,
        toAccountId: savings.id,
        amountMinor: 75000,
        occurredOn: "2026-05-15",
        note: "Monthly savings sweep",
      })
      .expect(201);

    expect(transfer.body.transferGroupId).toEqual(expect.any(String));
    expect(transfer.body.transactions).toHaveLength(2);
    expect(transfer.body.transactions[0]).toMatchObject({
      type: "TRANSFER_OUT",
      category_id: null,
      amount_minor: 75000,
      transfer_group_id: transfer.body.transferGroupId,
    });
    expect(transfer.body.transactions[1]).toMatchObject({
      type: "TRANSFER_IN",
      category_id: null,
      amount_minor: 75000,
      transfer_group_id: transfer.body.transferGroupId,
    });
    expect(transfer.body.balances).toEqual({
      fromAccountId: checking.id,
      fromBalanceMinor: 1925000,
      toAccountId: savings.id,
      toBalanceMinor: 575000,
    });
  });

  it("atomically deletes BOTH transfer legs and reverses BOTH account balances when either leg is deleted", async () => {
    const { token } = await registerUser("delete-transfer@example.com");
    const checking = await createAccount(token, {
      name: "BPI Checking",
      type: "CHECKING",
      openingBalanceMinor: 1500000,
    });
    const savings = await createAccount(token, {
      name: "Maya Savings",
      type: "SAVINGS",
      openingBalanceMinor: 400000,
    });

    const transferRes = await request(app)
      .post("/api/v1/transactions/transfer")
      .set(authHeader(token))
      .send({
        fromAccountId: checking.id,
        toAccountId: savings.id,
        amountMinor: 250000,
        occurredOn: "2026-05-18",
      })
      .expect(201);

    const [outLeg, inLeg] = transferRes.body.transactions as { id: string }[];

    void outLeg;
    void inLeg;
    void pool;

    // 1. Delete the TRANSFER_OUT leg -> 204 No Content
    await request(app)
      .delete(`/api/v1/transactions/${outLeg.id}`)
      .set(authHeader(token))
      .expect(204);

    // 2. Paired TRANSFER_IN leg must already be gone -> 404 Not Found
    await request(app)
      .delete(`/api/v1/transactions/${inLeg.id}`)
      .set(authHeader(token))
      .expect(404);

    // 3. Both account balances must revert to their exact opening balances
    const accountsRes = await request(app)
      .get("/api/v1/accounts")
      .set(authHeader(token))
      .expect(200);

    const balancesById = new Map<string, number>(
      accountsRes.body.accounts.map(
        (a: { id: string; current_balance_minor: number }) => [
          a.id,
          a.current_balance_minor,
        ],
      ),
    );
    expect(balancesById.get(checking.id)).toBe(1500000);
    expect(balancesById.get(savings.id)).toBe(400000);

    // 4. Confirm zero orphaned rows remain in PostgreSQL
    const countRes = await pool.query<{ count: number }>(
      "SELECT COUNT(*)::int AS count FROM transactions",
    );
    expect(countRes.rows[0].count).toBe(0);
  });
});
