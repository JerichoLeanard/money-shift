import { pool } from "../../src/config/db";
import { runMigrations } from "../../src/db/migrate";

const EXPECTED_TEST_DB = "moneyshift_test";

export async function assertConnectedToTestDb(): Promise<void> {
  const result = await pool.query<{ db_name: string }>(
    "SELECT current_database() AS db_name",
  );
  const actualDb = result.rows[0]?.db_name;
  if (actualDb !== EXPECTED_TEST_DB) {
    throw new Error(
      `Refusing to run integration tests against '${actualDb}'. Expected '${EXPECTED_TEST_DB}'.`,
    );
  }
}

export async function ensureTestDatabaseReady(): Promise<void> {
  await assertConnectedToTestDb();
  await runMigrations();
}

export async function resetTestDatabase(): Promise<void> {
  await assertConnectedToTestDb();
  await pool.query(`
    TRUNCATE TABLE
      alerts,
      budget_caps,
      categorization_rules,
      transactions,
      recurring_rules,
      categories,
      accounts,
      users
    RESTART IDENTITY CASCADE;
  `);
}

export async function closeTestDb(): Promise<void> {
  await pool.end();
}
