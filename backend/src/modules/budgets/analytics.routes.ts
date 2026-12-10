import { Router } from "express";
import { requireAuth } from "../../middleware/auth";
import { validate } from "../../middleware/validate";
import { asyncHandler } from "../../shared/asyncHandler";
import { budgetsController } from "./budgets.controller";
import { monthlyAnalyticsQuerySchema } from "./budgets.schema";

export const analyticsRouter = Router();

analyticsRouter.use(requireAuth);
analyticsRouter.get(
  "/monthly",
  validate(monthlyAnalyticsQuerySchema, "query"),
  asyncHandler(budgetsController.monthlyAnalytics),
);
