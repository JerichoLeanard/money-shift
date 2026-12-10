import { Router } from "express";
import { requireAuth } from "../../middleware/auth";
import { validate } from "../../middleware/validate";
import { asyncHandler } from "../../shared/asyncHandler";
import { budgetsController } from "./budgets.controller";
import { upsertBudgetSchema } from "./budgets.schema";

export const budgetsRouter = Router();

budgetsRouter.use(requireAuth);
budgetsRouter.put(
  "/",
  validate(upsertBudgetSchema),
  asyncHandler(budgetsController.upsert),
);
