import cors from "cors";
import express from "express";
import rateLimit from "express-rate-limit";
import helmet from "helmet";
import { checkDatabaseConnection } from "./config/db";
import { env } from "./config/env";
import { errorHandler } from "./middleware/errorHandler";
import { requestLogger } from "./middleware/requestLogger";
import { accountsRouter } from "./modules/accounts/accounts.routes";
import { adminRouter } from "./modules/admin/admin.routes";
import { alertsRouter } from "./modules/alerts/alerts.routes";
import { authRouter } from "./modules/auth/auth.routes";
import { analyticsRouter } from "./modules/budgets/analytics.routes";
import { budgetsRouter } from "./modules/budgets/budgets.routes";
import { categoriesRouter } from "./modules/categories/categories.routes";
import { categorizationRulesRouter } from "./modules/categories/rules.routes";
import { forecastRouter } from "./modules/forecast/forecast.routes";
import { insightsRouter } from "./modules/insights/insights.routes";
import { recurringRouter } from "./modules/recurring/recurring.routes";
import { transactionsRouter } from "./modules/transactions/transactions.routes";
import { NotFoundError, UnauthorizedError } from "./shared/errors";

export interface CreateAppOptions {
  enableRateLimitInTest?: boolean;
  authRateLimitMax?: number;
  apiRateLimitMax?: number;
}

export function createApp(options: CreateAppOptions = {}) {
  const app = express();

  app.set("trust proxy", env.trustProxy);
  app.disable("x-powered-by");

  app.use(requestLogger);
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'none'"],
          frameAncestors: ["'none'"],
        },
      },
      frameguard: { action: "deny" },
      referrerPolicy: { policy: "strict-origin-when-cross-origin" },
    }),
  );

  app.use(
    cors({
      origin(requestOrigin, callback) {
        // Allow same-origin / server-to-server / curl requests without an Origin header
        if (!requestOrigin) {
          callback(null, true);
          return;
        }
        if (env.corsOrigins.includes(requestOrigin)) {
          callback(null, true);
          return;
        }
        callback(new UnauthorizedError("CORS origin not allowed"));
      },
      methods: ["GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"],
      allowedHeaders: ["Content-Type", "Authorization", "X-Request-Id"],
      exposedHeaders: ["X-Request-Id", "RateLimit", "RateLimit-Policy"],
      maxAge: 600,
    }),
  );

  app.use(express.json({ limit: "1mb" }));

  const skipRateLimit = () =>
    env.nodeEnv === "test" && !options.enableRateLimitInTest;

  const apiLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: options.apiRateLimitMax ?? 300,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    skip: skipRateLimit,
    message: {
      error: {
        code: "RATE_LIMIT_EXCEEDED",
        message: "Too many requests. Please try again later.",
      },
    },
  });

  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: options.authRateLimitMax ?? 15,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    skip: skipRateLimit,
    message: {
      error: {
        code: "AUTH_RATE_LIMIT_EXCEEDED",
        message:
          "Too many authentication attempts. Please try again in 15 minutes.",
      },
    },
  });

  app.use("/api/v1", apiLimiter);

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

  app.use("/api/v1/auth", authLimiter, authRouter);
  app.use("/api/v1/accounts", accountsRouter);
  app.use("/api/v1/categories", categoriesRouter);
  app.use("/api/v1/categorization-rules", categorizationRulesRouter);
  app.use("/api/v1/transactions", transactionsRouter);
  app.use("/api/v1/recurring-rules", recurringRouter);
  app.use("/api/v1/budgets", budgetsRouter);
  app.use("/api/v1/analytics", analyticsRouter);
  app.use("/api/v1/forecast", forecastRouter);
  app.use("/api/v1/alerts", alertsRouter);
  app.use("/api/v1/admin", adminRouter);
  app.use("/api/v1/insights", insightsRouter);

  app.use((_req, _res, next) => {
    next(new NotFoundError("Endpoint not found"));
  });

  app.use(errorHandler);

  return app;
}
