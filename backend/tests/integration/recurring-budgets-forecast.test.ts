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

describe("Recurring Materialization, Budget Alerts & Non-Destructive Forecasting", () => {
  it("materializes clamped 31st-of-month recurring rules idempotently without double-debiting", async () => {
    const { token } = await registerUser("recurring@example.com");
    const checking = await createAccount(token, {
      name: "BPI Checking",
      type: "CHECKING",
      openingBalanceMinor: 5000000,
    });
    const rent = await createCategory(token, {
      name: "Rent",
      kind: "EXPENSE",
      spendingClass: "ESSENTIAL",
    });

    await request(app)
      .post("/api/v1/recurring-rules")
      .set(authHeader(token))
      .send({
        accountId: checking.id,
        categoryId: rent.id,
        type: "EXPENSE",
        amountMinor: 1000000,
        description: "Condo Lease",
        cadence: "MONTHLY",
        anchorDay: 31,
        startDate: "2026-01-31",
      })
      .expect(201);

    // Run #1: Jan 31, Feb 28 (clamped), Mar 31, Apr 30 (clamped) -> 4 occurrences * 1,000,000 = 4,000,000
    const mat1 = await request(app)
      .post("/api/v1/recurring-rules/materialize")
      .set(authHeader(token))
      .send({ upToDate: "2026-04-30" })
      .expect(200);

    expect(mat1.body).toEqual({
      upToDate: "2026-04-30",
      materialized: 4,
      skippedExisting: 0,
      updatedAccounts: [
        {
          accountId: checking.id,
          name: "BPI Checking",
          currentBalanceMinor: 1000000,
        },
      ],
    });

    // Verify exact clamped occurrence dates in ledger
    const txRes = await request(app)
      .get("/api/v1/transactions")
      .set(authHeader(token))
      .expect(200);
    const dates = txRes.body.transactions
      .map((t: { occurred_on: string }) => t.occurred_on)
      .sort();
    expect(dates).toEqual([
      "2026-01-31",
      "2026-02-28",
      "2026-03-31",
      "2026-04-30",
    ]);

    // Run #2 (idempotent re-run): 0 materialized, 4 skippedExisting, balance unchanged
    const mat2 = await request(app)
      .post("/api/v1/recurring-rules/materialize")
      .set(authHeader(token))
      .send({ upToDate: "2026-04-30" })
      .expect(200);

    expect(mat2.body).toEqual({
      upToDate: "2026-04-30",
      materialized: 0,
      skippedExisting: 4,
      updatedAccounts: [],
    });
  });

  it("computes monthly analytics excluding transfers and deduplicates 80%/100% budget alerts", async () => {
    const { token } = await registerUser("budgets@example.com");
    const checking = await createAccount(token, {
      name: "BPI Checking",
      type: "CHECKING",
      openingBalanceMinor: 2000000,
    });
    const savings = await createAccount(token, {
      name: "Maya Savings",
      type: "SAVINGS",
      openingBalanceMinor: 1000000,
    });
    const dining = await createCategory(token, {
      name: "Dining Out",
      kind: "EXPENSE",
      spendingClass: "LUXURY",
    });

    // Set 100,000 centavos (PHP 1,000.00) cap for 2026-05
    await request(app)
      .put("/api/v1/budgets")
      .set(authHeader(token))
      .send({
        categoryId: dining.id,
        monthKey: "2026-05",
        limitMinor: 100000,
      })
      .expect(200);

    // Spend 85,000 (85% -> WARNING) + internal transfer of 500,000 (must NOT count as expense/income)
    await request(app)
      .post("/api/v1/transactions")
      .set(authHeader(token))
      .send({
        accountId: checking.id,
        categoryId: dining.id,
        type: "EXPENSE",
        amountMinor: 85000,
        merchantRaw: "Bistro Dinner",
        occurredOn: "2026-05-10",
      })
      .expect(201);

    await request(app)
      .post("/api/v1/transactions/transfer")
      .set(authHeader(token))
      .send({
        fromAccountId: checking.id,
        toAccountId: savings.id,
        amountMinor: 500000,
        occurredOn: "2026-05-11",
      })
      .expect(201);

    // Call analytics twice -> should create only ONE BUDGET_WARNING alert
    const analytics1 = await request(app)
      .get("/api/v1/analytics/monthly?month=2026-05")
      .set(authHeader(token))
      .expect(200);
    await request(app)
      .get("/api/v1/analytics/monthly?month=2026-05")
      .set(authHeader(token))
      .expect(200);

    expect(analytics1.body.totals).toMatchObject({
      incomeMinor: 0,
      luxuryMinor: 85000,
      totalExpenseMinor: 85000,
      netSavingsMinor: -85000,
    });

    const alertsAfterWarning = await request(app)
      .get("/api/v1/alerts")
      .set(authHeader(token))
      .expect(200);
    expect(alertsAfterWarning.body.alerts).toHaveLength(1);
    expect(alertsAfterWarning.body.alerts[0].type).toBe("BUDGET_WARNING");
    expect(alertsAfterWarning.body.unreadCount).toBe(1);

    // Spend another 25,000 (110% -> EXCEEDED) -> adds BUDGET_EXCEEDED alert
    await request(app)
      .post("/api/v1/transactions")
      .set(authHeader(token))
      .send({
        accountId: checking.id,
        categoryId: dining.id,
        type: "EXPENSE",
        amountMinor: 25000,
        merchantRaw: "Weekend Brunch",
        occurredOn: "2026-05-20",
      })
      .expect(201);

    await request(app)
      .get("/api/v1/analytics/monthly?month=2026-05")
      .set(authHeader(token))
      .expect(200);

    const alertsAfterExceeded = await request(app)
      .get("/api/v1/alerts")
      .set(authHeader(token))
      .expect(200);
    expect(alertsAfterExceeded.body.alerts).toHaveLength(2);
    expect(alertsAfterExceeded.body.unreadCount).toBe(2);

    // Mark one alert read
    const firstAlertId = alertsAfterExceeded.body.alerts[0].id as string;
    await request(app)
      .patch(`/api/v1/alerts/${firstAlertId}/read`)
      .set(authHeader(token))
      .expect(200);

    const afterRead = await request(app)
      .get("/api/v1/alerts")
      .set(authHeader(token))
      .expect(200);
    expect(afterRead.body.unreadCount).toBe(1);
  });

  it("runs baseline forecast (excluding non-liquid credit debt) and simulates What-If without mutating PostgreSQL", async () => {
    const { token } = await registerUser("forecast-api@example.com");
    const checking = await createAccount(token, {
      name: "BPI Checking",
      type: "CHECKING",
      openingBalanceMinor: 1000000,
    });
    // Credit accounts default to is_liquid = false and must NOT reduce startingLiquidBalanceMinor
    await createAccount(token, {
      name: "BDO Credit Card",
      type: "CREDIT",
      openingBalanceMinor: -500000,
    });

    const salaryCat = await createCategory(token, {
      name: "Salary",
      kind: "INCOME",
    });
    const luxuryCat = await createCategory(token, {
      name: "Shopping",
      kind: "EXPENSE",
      spendingClass: "LUXURY",
    });

    await request(app)
      .post("/api/v1/recurring-rules")
      .set(authHeader(token))
      .send({
        accountId: checking.id,
        categoryId: salaryCat.id,
        type: "INCOME",
        amountMinor: 200000,
        description: "Monthly Retainer",
        cadence: "MONTHLY",
        anchorDay: 15,
        startDate: "2026-01-15",
      })
      .expect(201);

    // Seed 1 historical month (2026-05) with 60,000 luxury spending
    await request(app)
      .post("/api/v1/transactions")
      .set(authHeader(token))
      .send({
        accountId: checking.id,
        categoryId: luxuryCat.id,
        type: "EXPENSE",
        amountMinor: 60000,
        merchantRaw: "Mall Purchase",
        occurredOn: "2026-05-10",
      })
      .expect(201);

    // Note: checking balance is now 1,000,000 - 60,000 = 940,000; BDO Credit (-500,000) excluded
    const baselineRes = await request(app)
      .get("/api/v1/forecast?months=3&startMonth=2026-06")
      .set(authHeader(token))
      .expect(200);

    expect(baselineRes.body.startingLiquidBalanceMinor).toBe(940000);
    expect(baselineRes.body.confidenceLevel).toBe("MEDIUM");

    void pool;

    // 1. Run What-If simulation (50% luxury cut + PHP 12,000 laptop in Month 1)
    const simRes = await request(app)
      .post("/api/v1/forecast/simulate")
      .set(authHeader(token))
      .send({
        months: 3,
        startMonth: "2026-06",
        luxuryReductionPct: 50,
        oneTimePurchases: [
          { monthOffset: 1, amountMinor: 1200000, label: "New Laptop" },
        ],
      })
      .expect(200);

    // 2. Baseline inside simulation response matches GET /api/v1/forecast
    expect(simRes.body.baseline.projections).toEqual(
      baselineRes.body.projections,
    );

    // 3. Simulated runway flags negative deficit in Month 1 (2026-06)
    expect(simRes.body.simulated.summary.hasNegativeRunway).toBe(true);
    expect(simRes.body.simulated.summary.firstDeficitMonth).toBe("2026-06");

    // 4. Non-destructive guarantee: PostgreSQL ledger and account balances are untouched
    const countRes = await pool.query<{ count: number }>(
      "SELECT COUNT(*)::int AS count FROM transactions",
    );
    expect(countRes.rows[0].count).toBe(1);

    const accountsRes = await request(app)
      .get("/api/v1/accounts")
      .set(authHeader(token))
      .expect(200);
    expect(accountsRes.body.liquidBalanceMinor).toBe(940000);
  });
});
