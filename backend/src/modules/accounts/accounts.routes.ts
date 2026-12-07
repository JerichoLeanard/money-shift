import { Router } from "express";
import { requireAuth } from "../../middleware/auth";
import { validate } from "../../middleware/validate";
import { asyncHandler } from "../../shared/asyncHandler";
import { accountsController } from "./accounts.controller";
import {
  accountIdParamSchema,
  createAccountSchema,
  updateAccountSchema,
} from "./accounts.schema";

export const accountsRouter = Router();

accountsRouter.use(requireAuth);

accountsRouter.get("/", asyncHandler(accountsController.list));
accountsRouter.post("/", validate(createAccountSchema), asyncHandler(accountsController.create));
accountsRouter.patch(
  "/:id",
  validate(accountIdParamSchema, "params"),
  validate(updateAccountSchema),
  asyncHandler(accountsController.update)
);
