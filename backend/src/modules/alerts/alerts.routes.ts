import { Router } from "express";
import { requireAuth } from "../../middleware/auth";
import { validate } from "../../middleware/validate";
import { asyncHandler } from "../../shared/asyncHandler";
import { alertsController } from "./alerts.controller";
import { alertIdParamSchema } from "./alerts.schema";

export const alertsRouter = Router();

alertsRouter.use(requireAuth);

alertsRouter.get("/", asyncHandler(alertsController.list));
alertsRouter.patch(
  "/:id/read",
  validate(alertIdParamSchema, "params"),
  asyncHandler(alertsController.markRead),
);
