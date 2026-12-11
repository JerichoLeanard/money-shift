import { Router } from "express";
import { requireAdmin, requireAuth } from "../../middleware/auth";
import { validate } from "../../middleware/validate";
import { asyncHandler } from "../../shared/asyncHandler";
import { adminController } from "./admin.controller";
import { updateUserStatusSchema } from "./admin.schema";

export const adminRouter = Router();

adminRouter.use(requireAuth, requireAdmin);

adminRouter.get("/dashboard", asyncHandler(adminController.dashboard));
adminRouter.patch(
  "/users/:id/status",
  validate(updateUserStatusSchema),
  asyncHandler(adminController.updateUserStatus),
);
