import { Request, Response } from "express";
import { UnauthorizedError } from "../../shared/errors";
import { CreateAccountInput, UpdateAccountInput } from "./accounts.schema";
import { accountsService } from "./accounts.service";

export const accountsController = {
  async list(req: Request, res: Response): Promise<void> {
    if (!req.user) throw new UnauthorizedError();
    const result = await accountsService.listAccounts(req.user.id);
    res.status(200).json(result);
  },

  async create(req: Request, res: Response): Promise<void> {
    if (!req.user) throw new UnauthorizedError();
    const result = await accountsService.createAccount(
      req.user.id,
      req.body as CreateAccountInput,
    );
    res.status(201).json(result);
  },

  async update(req: Request, res: Response): Promise<void> {
    if (!req.user) throw new UnauthorizedError();
    const result = await accountsService.updateAccount(
      req.user.id,
      req.params.id as string,
      req.body as UpdateAccountInput,
    );
    res.status(200).json(result);
  },
};
