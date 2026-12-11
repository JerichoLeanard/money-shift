import { pool } from "../config/db";

async function promoteAdmin(): Promise<void> {
  const emailArg = process.argv[2]?.trim().toLowerCase();
  if (!emailArg || !emailArg.includes("@")) {
    console.error("Usage: npm run db:promote-admin -- <user-email>");
    process.exitCode = 1;
    return;
  }

  const result = await pool.query<{ id: string; email: string; role: string }>(
    `UPDATE users
     SET role = 'ADMIN', is_active = TRUE
     WHERE email = $1
     RETURNING id, email, role`,
    [emailArg],
  );

  if (result.rowCount === 0) {
    console.error(`[promote-admin] No user found with email: ${emailArg}`);
    process.exitCode = 1;
    return;
  }

  const user = result.rows[0];
  console.log(
    `[promote-admin] Promoted ${user.email} (${user.id}) to ${user.role}.`,
  );
}

promoteAdmin()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
