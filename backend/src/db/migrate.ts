import fs from "node:fs/promises";
import path from "node:path";
import { pool } from "../config/db";

async function ensureMigrationsTable(): Promise<void> {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      filename TEXT PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);
}

async function getAppliedMigrations(): Promise<Set<string>> {
  const result = await pool.query<{ filename: string }>(
    "SELECT filename FROM schema_migrations ORDER BY filename ASC",
  );
  return new Set(result.rows.map((row) => row.filename));
}

export async function runMigrations(): Promise<void> {
  await ensureMigrationsTable();
  const applied = await getAppliedMigrations();

  const migrationsDir = path.resolve(__dirname, "../../migrations");
  const entries = await fs.readdir(migrationsDir);
  const sqlFiles = entries.filter((file) => file.endsWith(".sql")).sort();

  let appliedCount = 0;

  for (const filename of sqlFiles) {
    if (applied.has(filename)) {
      console.log(`[migrate] Skipping already applied: ${filename}`);
      continue;
    }
    const fullPath = path.join(migrationsDir, filename);
    const sql = await fs.readFile(fullPath, "utf8");
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(sql);
      await client.query(
        "INSERT INTO schema_migrations (filename) VALUES ($1)",
        [filename],
      );
      await client.query("COMMIT");
      appliedCount += 1;
      console.log(`[migrate] Applied: ${filename}`);
    } catch (error) {
      await client.query("ROLLBACK");
      console.error(`[migrate] Failed on ${filename}; rolled back.`);
      throw error;
    } finally {
      client.release();
    }
  }

  console.log(`[migrate] Complete. ${appliedCount} new migration(s) applied.`);
}

if (require.main === module) {
  runMigrations()
    .catch((err) => {
      console.error(err);
      process.exitCode = 1;
    })
    .finally(async () => {
      await pool.end();
    });
}
