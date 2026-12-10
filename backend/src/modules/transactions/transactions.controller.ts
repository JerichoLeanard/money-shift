import { Request, Response } from "express";
import { UnauthorizedError, ValidationError } from "../../shared/errors";
import {
  CreateTransactionInput,
  CreateTransferInput,
  ListTransactionsQuery,
} from "./transactions.schema";
import { transactionsService } from "./transactions.service";

export const transactionsController = {
  async list(req: Request, res: Response): Promise<void> {
    if (!req.user) throw new UnauthorizedError();
    const result = await transactionsService.listTransactions(
      req.user.id,
      req.query as unknown as ListTransactionsQuery,
    );
    res.status(200).json(result);
  },

  async create(req: Request, res: Response): Promise<void> {
    if (!req.user) throw new UnauthorizedError();
    const result = await transactionsService.createTransaction(
      req.user.id,
      req.body as CreateTransactionInput,
    );
    res.status(201).json(result);
  },

  async transfer(req: Request, res: Response): Promise<void> {
    if (!req.user) throw new UnauthorizedError();
    const result = await transactionsService.createTransfer(
      req.user.id,
      req.body as CreateTransferInput,
    );
    res.status(201).json(result);
  },

  async remove(req: Request, res: Response): Promise<void> {
    if (!req.user) throw new UnauthorizedError();
    await transactionsService.deleteTransaction(
      req.user.id,
      req.params.id as string,
    );
    res.status(204).send();
  },

  async importCsv(req: Request, res: Response): Promise<void> {
    if (!req.user) throw new UnauthorizedError();
    if (!req.file) {
      throw new ValidationError(
        "CSV file is required (multipart field name: 'file')",
      );
    }

    const csvText = req.file.buffer.toString("utf8");
    const result = await transactionsService.importCsv(
      req.user.id,
      req.params.id as string,
      csvText,
    );
    res.status(201).json(result);
  },
};
