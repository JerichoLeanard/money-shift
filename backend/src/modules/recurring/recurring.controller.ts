import { Request, Response } from "express";
import { UnauthorizedError } from "../../shared/errors";
import {
  CreateRecurringRuleInput,
  MaterializeRecurringInput,
  UpdateRecurringRuleInput,
} from "./recurring.schema";
import { recurringService } from "./recurring.service";

export const recurringController = {
  async list(req: Request, res: Response): Promise<void> {
    if (!req.user) throw new UnauthorizedError();
    const result = await recurringService.listRules(req.user.id);
    res.status(200).json(result);
  },

  async create(req: Request, res: Response): Promise<void> {
    if (!req.user) throw new UnauthorizedError();
    const result = await recurringService.createRule(
      req.user.id,
      req.body as CreateRecurringRuleInput,
    );
    res.status(201).json(result);
  },

  async update(req: Request, res: Response): Promise<void> {
    if (!req.user) throw new UnauthorizedError();
    const result = await recurringService.updateRule(
      req.user.id,
      req.params.id as string,
      req.body as UpdateRecurringRuleInput,
    );
    res.status(200).json(result);
  },

  async remove(req: Request, res: Response): Promise<void> {
    if (!req.user) throw new UnauthorizedError();
    await recurringService.deleteRule(req.user.id, req.params.id as string);
    res.status(204).send();
  },

  async materialize(req: Request, res: Response): Promise<void> {
    if (!req.user) throw new UnauthorizedError();
    const body = req.body as MaterializeRecurringInput | undefined;
    const result = await recurringService.materializeDue(
      req.user.id,
      body?.upToDate,
    );
    res.status(200).json(result);
  },
};
