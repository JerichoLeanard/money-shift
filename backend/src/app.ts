import express from "express";
import { checkDatabaseConnection } from "./config/db";

export function createApp() {
  const app = express();
  app.use(express.json());

  app.get("/api/v1/health", async (_req, res) => {
    try {
      const dbOk = await checkDatabaseConnection();
      if (!dbOk) {
        res.status(503).json({ status: "error", database: "disconnected" });
        return;
      }
      res.status(200).json({
        status: "ok",
        service: "money-shift-api",
        database: "connected",
        timestamp: new Date().toISOString(),
      });
    } catch {
      res.status(503).json({ status: "error", database: "disconnected" });
    }
  });

  return app;
}