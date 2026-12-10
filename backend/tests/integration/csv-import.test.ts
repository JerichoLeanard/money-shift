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

describe("Multipart CSV Batch Import & Deduplication (HTTP + PostgreSQL)", () => {
  it("imports valid CSV rows, preserves identical same-day purchases via daily_seq, and deduplicates re-uploads", async () => {
    const { token } = await registerUser("csv-ok@example.com");
    const checking = await createAccount(token, {
      name: "BPI Checking",
      type: "CHECKING",
      openingBalanceMinor: 1000000,
    });
    const utilities = await createCategory(token, {
      name: "Utilities",
      kind: "EXPENSE",
      spendingClass: "ESSENTIAL",
    });

    await request(app)
      .post("/api/v1/categorization-rules")
      .set(authHeader(token))
      .send({ matchKeyword: "MERALCO", categoryId: utilities.id, priority: 10 })
      .expect(201);

    const csvPayload = [
      "date,amount,merchant",
      "2026-05-03,-150.00,Starbucks BGC",
      "2026-05-03,-150.00,Starbucks BGC",
      "2026-05-04,-2500.50,MERALCO ONLINE",
      "2026-05-05,+10000.00,Client Invoice",
    ].join("\n");

    // Upload #1: all 4 rows imported (net delta = -15000 - 15000 - 250050 + 1000000 = +719950)
    const firstUpload = await request(app)
      .post(`/api/v1/accounts/${checking.id}/import-csv`)
      .set(authHeader(token))
      .attach("file", Buffer.from(csvPayload, "utf8"), "statement.csv")
      .expect(201);

    expect(firstUpload.body).toEqual({
      imported: 4,
      skippedDuplicates: 0,
      accountBalanceMinor: 1719950,
    });

    // Verify Meralco row was auto-categorized
    const txList = await request(app)
      .get("/api/v1/transactions")
      .set(authHeader(token))
      .expect(200);
    const meralcoTx = txList.body.transactions.find(
      (t: { merchant_raw: string }) => t.merchant_raw === "MERALCO ONLINE",
    );
    expect(meralcoTx.category_id).toBe(utilities.id);

    // Upload #2 (exact re-upload): PostgreSQL uq_transactions_account_dedupe skips all 4 without mutating balance
    const secondUpload = await request(app)
      .post(`/api/v1/accounts/${checking.id}/import-csv`)
      .set(authHeader(token))
      .attach("file", Buffer.from(csvPayload, "utf8"), "statement.csv")
      .expect(201);

    expect(secondUpload.body).toEqual({
      imported: 0,
      skippedDuplicates: 4,
      accountBalanceMinor: 1719950,
    });
  });

  it("rolls back the ENTIRE batch with 400 when any row has an impossible calendar date (2026-02-30)", async () => {
    const { token } = await registerUser("csv-atomic@example.com");
    const checking = await createAccount(token, {
      name: "BPI Checking",
      type: "CHECKING",
      openingBalanceMinor: 500000,
    });

    const badCsv = [
      "date,amount,merchant",
      "2026-05-01,-100.00,Valid Coffee",
      "2026-02-30,-200.00,Impossible Date",
    ].join("\n");

    const res = await request(app)
      .post(`/api/v1/accounts/${checking.id}/import-csv`)
      .set(authHeader(token))
      .attach("file", Buffer.from(badCsv, "utf8"), "bad.csv")
      .expect(400);

    expect(res.body.error.details).toEqual([
      expect.objectContaining({ row: 3, field: "date" }),
    ]);

    // Zero rows committed and balance completely untouched
    const countRes = await pool.query<{ count: number }>(
      "SELECT COUNT(*)::int AS count FROM transactions",
    );
    expect(countRes.rows[0].count).toBe(0);

    const accRes = await request(app)
      .get("/api/v1/accounts")
      .set(authHeader(token))
      .expect(200);
    expect(accRes.body.accounts[0].current_balance_minor).toBe(500000);
  });

  it("blocks uploading CSV into another user's account (404)", async () => {
    const userA = await registerUser("csv-owner@example.com");
    const userB = await registerUser("csv-intruder@example.com");
    const accountA = await createAccount(userA.token, {
      name: "Owner Checking",
      type: "CHECKING",
      openingBalanceMinor: 100000,
    });

    const csv = "date,amount,merchant\n2026-05-01,-50.00,Test";

    await request(app)
      .post(`/api/v1/accounts/${accountA.id}/import-csv`)
      .set(authHeader(userB.token))
      .attach("file", Buffer.from(csv, "utf8"), "intruder.csv")
      .expect(404);
  });
});
