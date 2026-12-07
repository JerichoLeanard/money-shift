import cors from "cors";
import express from "express";
import { checkDatabaseConnection } from "./config/db";
import { errorHandler } from "./middleware/errorHandler";
import { accountsRouter } from "./modules/accounts/accounts.routes";
import { authRouter } from "./modules/auth/auth.routes";
import { categoriesRouter } from "./modules/categories/categories.routes";
import { categorizationRulesRouter } from "./modules/categories/rules.routes";
import { recurringRouter } from "./modules/recurring/recurring.routes";
import { transactionsRouter } from "./modules/transactions/transactions.routes";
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
  app.use("/api/v1/accounts", accountsRouter);
  app.use("/api/v1/categories", categoriesRouter);
  app.use("/api/v1/categorization-rules", categorizationRulesRouter);
  app.use("/api/v1/transactions", transactionsRouter);
  app.use("/api/v1/recurring-rules", recurringRouter);

  app.use((_req, _res, next) => {
    next(new NotFoundError("Endpoint not found"));
  });

  app.use(errorHandler);

  return app;
}
