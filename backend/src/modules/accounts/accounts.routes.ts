import { Router } from "express";
import multer from "multer";
import { requireAuth } from "../../middleware/auth";
import { validate } from "../../middleware/validate";
import { asyncHandler } from "../../shared/asyncHandler";
import { transactionsController } from "../transactions/transactions.controller";
import { accountsController } from "./accounts.controller";
import {
  accountIdParamSchema,
  createAccountSchema,
  updateAccountSchema,
} from "./accounts.schema";

const csvUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 2 * 1024 * 1024, files: 1 },
});

export const accountsRouter = Router();

accountsRouter.use(requireAuth);

accountsRouter.get("/", asyncHandler(accountsController.list));
accountsRouter.post(
  "/",
  validate(createAccountSchema),
  asyncHandler(accountsController.create),
);
accountsRouter.patch(
  "/:id",
  validate(accountIdParamSchema, "params"),
  validate(updateAccountSchema),
  asyncHandler(accountsController.update),
);
accountsRouter.post(
  "/:id/import-csv",
  validate(accountIdParamSchema, "params"),
  csvUpload.single("file"),
  asyncHandler(transactionsController.importCsv),
);
