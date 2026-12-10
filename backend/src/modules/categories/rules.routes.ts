import { Router } from "express";
import { requireAuth } from "../../middleware/auth";
import { validate } from "../../middleware/validate";
import { asyncHandler } from "../../shared/asyncHandler";
import { categoriesController } from "./categories.controller";
import { createRuleSchema, uuidParamSchema } from "./categories.schema";

export const categorizationRulesRouter = Router();

categorizationRulesRouter.use(requireAuth);

categorizationRulesRouter.get(
  "/",
  asyncHandler(categoriesController.listRules),
);
categorizationRulesRouter.post(
  "/",
  validate(createRuleSchema),
  asyncHandler(categoriesController.createRule),
);
categorizationRulesRouter.delete(
  "/:id",
  validate(uuidParamSchema, "params"),
  asyncHandler(categoriesController.deleteRule),
);
