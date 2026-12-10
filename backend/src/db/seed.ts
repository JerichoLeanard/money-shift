import bcrypt from "bcryptjs";
import { pool } from "../config/db";

// Deterministic UUIDs make the development seed script strictly idempotent.
const IDS = {
  user: "11111111-1111-4111-8111-111111111111",
  accounts: {
    checking: "22222222-2222-4222-8222-222222222201",
    savings: "22222222-2222-4222-8222-222222222202",
    credit: "22222222-2222-4222-8222-222222222203",
  },
  categories: {
    salary: "33333333-3333-4333-8333-333333333301",
    rent: "33333333-3333-4333-8333-333333333302",
    utilities: "33333333-3333-4333-8333-333333333303",
    groceries: "33333333-3333-4333-8333-333333333304",
    dining: "33333333-3333-4333-8333-333333333305",
    gaming: "33333333-3333-4333-8333-333333333306",
  },
  catRules: {
    meralco: "44444444-4444-4444-8444-444444444401",
    puregold: "44444444-4444-4444-8444-444444444402",
    steam: "44444444-4444-4444-8444-444444444403",
  },
  recurring: {
    salary: "55555555-5555-4555-8555-555555555501",
    rent: "55555555-5555-4555-8555-555555555502",
    utilities: "55555555-5555-4555-8555-555555555503",
  },
  transferGroup: "99999999-9999-4999-8999-999999999901",
};

export async function seedDatabase(): Promise<void> {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    // 1. Demo User (password_hash replaced with real salted hash in Phase 5 Auth)
    await client.query(
      `INSERT INTO users (id, email, password_hash, currency_code)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (id) DO UPDATE SET password_hash = EXCLUDED.password_hash`,
      [
        IDS.user,
        "demo@moneyshift.local",
        await bcrypt.hash("DemoPass123!", 12),
        "PHP",
      ],
    );

    // 2. Accounts (centavos: 2500000 = PHP 25,000.00; -500000 = -PHP 5,000.00 credit balance)
    const accounts = [
      [IDS.accounts.checking, "BPI Checking", "CHECKING", 2500000, true],
      [IDS.accounts.savings, "Maya Savings", "SAVINGS", 4000000, true],
      [IDS.accounts.credit, "BDO Credit Card", "CREDIT", -500000, false],
    ] as const;

    for (const [id, name, type, openingMinor, isLiquid] of accounts) {
      await client.query(
        `INSERT INTO accounts (id, user_id, name, type, opening_balance_minor, current_balance_minor, is_liquid)
         VALUES ($1, $2, $3, $4, $5, $5, $6)
         ON CONFLICT (id) DO NOTHING`,
        [id, IDS.user, name, type, openingMinor, isLiquid],
      );
    }

    // 3. Categories (INCOME requires NULL spending_class; EXPENSE requires ESSENTIAL or LUXURY)
    const categories = [
      [IDS.categories.salary, "Salary", "INCOME", null],
      [IDS.categories.rent, "Rent", "EXPENSE", "ESSENTIAL"],
      [IDS.categories.utilities, "Utilities", "EXPENSE", "ESSENTIAL"],
      [IDS.categories.groceries, "Groceries", "EXPENSE", "ESSENTIAL"],
      [IDS.categories.dining, "Dining Out", "EXPENSE", "LUXURY"],
      [IDS.categories.gaming, "Gaming & Gadgets", "EXPENSE", "LUXURY"],
    ] as const;

    for (const [id, name, kind, spendingClass] of categories) {
      await client.query(
        `INSERT INTO categories (id, user_id, name, kind, spending_class)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (id) DO NOTHING`,
        [id, IDS.user, name, kind, spendingClass],
      );
    }

    // 4. Keyword Auto-Categorization Rules (FR-10)
    const catRules = [
      [IDS.catRules.meralco, "MERALCO", IDS.categories.utilities, 10],
      [IDS.catRules.puregold, "PUREGOLD", IDS.categories.groceries, 20],
      [IDS.catRules.steam, "STEAM", IDS.categories.gaming, 30],
    ] as const;

    for (const [id, keyword, categoryId, priority] of catRules) {
      await client.query(
        `INSERT INTO categorization_rules (id, user_id, match_keyword, category_id, priority)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (id) DO NOTHING`,
        [id, IDS.user, keyword, categoryId, priority],
      );
    }

    // 5. Recurring Rules (Rent uses anchor_day = 31 to test month-end clamping)
    const recurringRules = [
      [
        IDS.recurring.salary,
        IDS.accounts.checking,
        IDS.categories.salary,
        "INCOME",
        3000000,
        "Monthly Salary",
        "MONTHLY",
        15,
        "2026-10-01",
      ],
      [
        IDS.recurring.rent,
        IDS.accounts.checking,
        IDS.categories.rent,
        "EXPENSE",
        1200000,
        "Apartment Rent",
        "MONTHLY",
        31,
        "2026-10-01",
      ],
      [
        IDS.recurring.utilities,
        IDS.accounts.checking,
        IDS.categories.utilities,
        "EXPENSE",
        350000,
        "Meralco Electricity",
        "MONTHLY",
        20,
        "2026-10-01",
      ],
    ] as const;

    for (const [
      id,
      accountId,
      categoryId,
      type,
      amountMinor,
      desc,
      cadence,
      anchorDay,
      startDate,
    ] of recurringRules) {
      await client.query(
        `INSERT INTO recurring_rules (
           id, user_id, account_id, category_id, type, amount_minor, description, cadence, anchor_day, start_date
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
         ON CONFLICT (id) DO NOTHING`,
        [
          id,
          IDS.user,
          accountId,
          categoryId,
          type,
          amountMinor,
          desc,
          cadence,
          anchorDay,
          startDate,
        ],
      );
    }

    // 6. Historical Transactions (Oct-Nov 2026 + paired internal transfer Checking -> Savings)
    const transactions = [
      // October 2026 recurring bills & salary
      [
        "66666666-6666-4666-8666-666666666601",
        IDS.accounts.checking,
        IDS.categories.salary,
        "INCOME",
        3000000,
        null,
        "ACME CORP PAYROLL",
        "acme corp payroll",
        "2026-10-15",
        IDS.recurring.salary,
        "2026-10-15",
      ],
      [
        "66666666-6666-4666-8666-666666666602",
        IDS.accounts.checking,
        IDS.categories.utilities,
        "EXPENSE",
        350000,
        null,
        "MERALCO BILL PAY",
        "meralco bill pay",
        "2026-10-20",
        IDS.recurring.utilities,
        "2026-10-20",
      ],
      [
        "66666666-6666-4666-8666-666666666603",
        IDS.accounts.checking,
        IDS.categories.rent,
        "EXPENSE",
        1200000,
        null,
        "APARTMENT RENT OCT",
        "apartment rent oct",
        "2026-10-31",
        IDS.recurring.rent,
        "2026-10-31",
      ],

      // November 2026 variable essentials, luxury spending, recurring bills, and transfer
      [
        "66666666-6666-4666-8666-666666666604",
        IDS.accounts.checking,
        IDS.categories.groceries,
        "EXPENSE",
        450000,
        null,
        "PUREGOLD SUPERMARKET",
        "puregold supermarket",
        "2026-11-05",
        null,
        null,
      ],
      [
        "66666666-6666-4666-8666-666666666605",
        IDS.accounts.checking,
        IDS.categories.dining,
        "EXPENSE",
        180000,
        null,
        "SAMGYUPSAL DINNER",
        "samgyupsal dinner",
        "2026-11-12",
        null,
        null,
      ],
      [
        "66666666-6666-4666-8666-666666666606",
        IDS.accounts.checking,
        IDS.categories.salary,
        "INCOME",
        3000000,
        null,
        "ACME CORP PAYROLL",
        "acme corp payroll",
        "2026-11-15",
        IDS.recurring.salary,
        "2026-11-15",
      ],
      [
        "66666666-6666-4666-8666-666666666607",
        IDS.accounts.credit,
        IDS.categories.gaming,
        "EXPENSE",
        250000,
        null,
        "STEAM GAMES STORE",
        "steam games store",
        "2026-11-18",
        null,
        null,
      ],
      [
        "66666666-6666-4666-8666-666666666608",
        IDS.accounts.checking,
        IDS.categories.utilities,
        "EXPENSE",
        350000,
        null,
        "MERALCO BILL PAY",
        "meralco bill pay",
        "2026-11-20",
        IDS.recurring.utilities,
        "2026-11-20",
      ],

      // Paired Transfer: PHP 5,000.00 Checking -> Savings (category_id is NULL)
      [
        "66666666-6666-4666-8666-666666666609",
        IDS.accounts.checking,
        null,
        "TRANSFER_OUT",
        500000,
        IDS.transferGroup,
        "Transfer to Maya Savings",
        "transfer to maya savings",
        "2026-11-25",
        null,
        null,
      ],
      [
        "66666666-6666-4666-8666-666666666610",
        IDS.accounts.savings,
        null,
        "TRANSFER_IN",
        500000,
        IDS.transferGroup,
        "Transfer from BPI Checking",
        "transfer from bpi checking",
        "2026-11-25",
        null,
        null,
      ],

      // November Rent clamped from anchor_day 31 -> Nov 30
      [
        "66666666-6666-4666-8666-666666666611",
        IDS.accounts.checking,
        IDS.categories.rent,
        "EXPENSE",
        1200000,
        null,
        "APARTMENT RENT NOV",
        "apartment rent nov",
        "2026-11-30",
        IDS.recurring.rent,
        "2026-11-30",
      ],
    ] as const;

    for (const [
      id,
      accountId,
      categoryId,
      type,
      amountMinor,
      transferGroupId,
      merchantRaw,
      merchantNorm,
      occurredOn,
      ruleId,
      occDate,
    ] of transactions) {
      await client.query(
        `INSERT INTO transactions (
           id, user_id, account_id, category_id, type, amount_minor,
           transfer_group_id, merchant_raw, merchant_normalized, occurred_on,
           recurring_rule_id, occurrence_date
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
         ON CONFLICT (id) DO NOTHING`,
        [
          id,
          IDS.user,
          accountId,
          categoryId,
          type,
          amountMinor,
          transferGroupId,
          merchantRaw,
          merchantNorm,
          occurredOn,
          ruleId,
          occDate,
        ],
      );
    }

    // 7. Reconcile cached account balances directly from opening_balance_minor + ledger rows
    await client.query(
      `UPDATE accounts a
       SET current_balance_minor = a.opening_balance_minor + COALESCE((
         SELECT SUM(
           CASE
             WHEN t.type IN ('INCOME', 'TRANSFER_IN') THEN t.amount_minor
             ELSE -t.amount_minor
           END
         )::BIGINT
         FROM transactions t
         WHERE t.account_id = a.id
       ), 0)
       WHERE a.user_id = $1`,
      [IDS.user],
    );

    // 8. Monthly Budget Caps for 2026-11
    const budgets = [
      [
        "77777777-7777-4777-8777-777777777701",
        IDS.categories.dining,
        "2026-11",
        200000,
      ],
      [
        "77777777-7777-4777-8777-777777777702",
        IDS.categories.gaming,
        "2026-11",
        200000,
      ],
    ] as const;

    for (const [id, categoryId, monthKey, limitMinor] of budgets) {
      await client.query(
        `INSERT INTO budget_caps (id, user_id, category_id, month_key, limit_minor)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (id) DO NOTHING`,
        [id, IDS.user, categoryId, monthKey, limitMinor],
      );
    }

    // 9. Sample In-App Alert (Gaming & Gadgets spent PHP 2,500.00 vs PHP 2,000.00 cap)
    await client.query(
      `INSERT INTO alerts (id, user_id, type, severity, message, context_key)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (id) DO NOTHING`,
      [
        "88888888-8888-4888-8888-888888888801",
        IDS.user,
        "BUDGET_EXCEEDED",
        "WARNING",
        "Gaming & Gadgets exceeded its PHP 2,000.00 cap for 2026-11 (spent PHP 2,500.00).",
        "budget:2026-11:gaming-gadgets",
      ],
    );

    await client.query("COMMIT");
    console.log(
      "[seed] Development dataset seeded and account balances reconciled.",
    );
  } catch (error) {
    await client.query("ROLLBACK");
    console.error("[seed] Failed; rolled back all changes.");
    throw error;
  } finally {
    client.release();
  }
}

if (require.main === module) {
  seedDatabase()
    .catch((err) => {
      console.error(err);
      process.exitCode = 1;
    })
    .finally(async () => {
      await pool.end();
    });
}
