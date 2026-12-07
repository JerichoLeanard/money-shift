import cors from "cors";
import express from "express";
import { checkDatabaseConnection } from "./config/db";
import { errorHandler } from "./middleware/errorHandler";
import { authRouter } from "./modules/auth/auth.routes";
import { NotFoundError } from "./shared/errors";

export function createApp() {
  const app = express();

  app.use(cors());
  app.use(express.json({ limit: "1mb" }));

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

  app.use("/api/v1/auth", authRouter);

  app.use((_req, _res, next) => {
    next(new NotFoundError("Endpoint not found"));
  });

  app.use(errorHandler);

  return app;
}
