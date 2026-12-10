import { Router } from "express";
import { requireAuth } from "../../middleware/auth";
import { validate } from "../../middleware/validate";
import { asyncHandler } from "../../shared/asyncHandler";
import { transactionsController } from "./transactions.controller";
import {
  createTransactionSchema,
  createTransferSchema,
  listTransactionsQuerySchema,
  transactionIdParamSchema,
} from "./transactions.schema";

export const transactionsRouter = Router();

transactionsRouter.use(requireAuth);

transactionsRouter.get(
  "/",
  validate(listTransactionsQuerySchema, "query"),
  asyncHandler(transactionsController.list),
);
transactionsRouter.post(
  "/",
  validate(createTransactionSchema),
  asyncHandler(transactionsController.create),
);
transactionsRouter.post(
  "/transfer",
  validate(createTransferSchema),
  asyncHandler(transactionsController.transfer),
);
transactionsRouter.delete(
  "/:id",
  validate(transactionIdParamSchema, "params"),
  asyncHandler(transactionsController.remove),
);
