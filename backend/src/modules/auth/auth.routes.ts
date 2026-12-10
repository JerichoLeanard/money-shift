import { Router } from "express";
import { requireAuth } from "../../middleware/auth";
import { validate } from "../../middleware/validate";
import { asyncHandler } from "../../shared/asyncHandler";
import { authController } from "./auth.controller";
import {
  loginSchema,
  registerSchema,
  updateCurrencySchema,
} from "./auth.schema";

export const authRouter = Router();

authRouter.post(
  "/register",
  validate(registerSchema),
  asyncHandler(authController.register),
);
authRouter.post(
  "/login",
  validate(loginSchema),
  asyncHandler(authController.login),
);
authRouter.get("/me", requireAuth, asyncHandler(authController.me));
authRouter.patch(
  "/currency",
  requireAuth,
  validate(updateCurrencySchema),
  asyncHandler(authController.updateCurrency),
);
