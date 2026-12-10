import { Router } from "express";
import { requireAuth } from "../../middleware/auth";
import { validate } from "../../middleware/validate";
import { asyncHandler } from "../../shared/asyncHandler";
import { recurringController } from "./recurring.controller";
import {
  createRecurringRuleSchema,
  materializeRecurringSchema,
  recurringIdParamSchema,
  updateRecurringRuleSchema,
} from "./recurring.schema";

export const recurringRouter = Router();

recurringRouter.use(requireAuth);

recurringRouter.get("/", asyncHandler(recurringController.list));
recurringRouter.post(
  "/",
  validate(createRecurringRuleSchema),
  asyncHandler(recurringController.create),
);
recurringRouter.post(
  "/materialize",
  validate(materializeRecurringSchema),
  asyncHandler(recurringController.materialize),
);
recurringRouter.patch(
  "/:id",
  validate(recurringIdParamSchema, "params"),
  validate(updateRecurringRuleSchema),
  asyncHandler(recurringController.update),
);
recurringRouter.delete(
  "/:id",
  validate(recurringIdParamSchema, "params"),
  asyncHandler(recurringController.remove),
);
