import { createApp } from "./app";
import { env } from "./config/env";
import { pool } from "./config/db";

const app = createApp();

const server = app.listen(env.port, "0.0.0.0", () => {
  console.log(`Money Shift API listening on port ${env.port} (${env.nodeEnv})`);
});

async function shutdown(signal: string) {
  console.log(`Received ${signal}. Closing HTTP server and DB pool...`);
  server.close(async () => {
    await pool.end();
    process.exit(0);
  });
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
