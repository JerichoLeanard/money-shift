import { Router } from "express";
import rateLimit from "express-rate-limit";
import { env } from "../../config/env";
import { requireAuth } from "../../middleware/auth";
import { validate } from "../../middleware/validate";
import { asyncHandler } from "../../shared/asyncHandler";
import { insightsController } from "./insights.controller";
import {
  monthlyInsightQuerySchema,
  refreshInsightBodySchema,
} from "./insights.schema";

export const insightsRouter = Router();

const refreshLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  skip: () => env.nodeEnv === "test",
  message: {
    error: {
      code: "INSIGHT_RATE_LIMIT_EXCEEDED",
      message: "Too many AI insight refreshes. Please wait a few minutes.",
    },
  },
});

insightsRouter.use(requireAuth);

insightsRouter.get(
  "/monthly",
  validate(monthlyInsightQuerySchema, "query"),
  asyncHandler(insightsController.getMonthly),
);

insightsRouter.post(
  "/monthly/refresh",
  refreshLimiter,
  validate(refreshInsightBodySchema),
  asyncHandler(insightsController.refreshMonthly),
);
