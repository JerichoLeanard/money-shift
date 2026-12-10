import { Request, Response } from "express";
import { UnauthorizedError } from "../../shared/errors";
import { CreateCategoryInput, CreateRuleInput } from "./categories.schema";
import { categoriesService } from "./categories.service";

export const categoriesController = {
  async listCategories(req: Request, res: Response): Promise<void> {
    if (!req.user) throw new UnauthorizedError();
    const result = await categoriesService.listCategories(req.user.id);
    res.status(200).json(result);
  },

  async createCategory(req: Request, res: Response): Promise<void> {
    if (!req.user) throw new UnauthorizedError();
    const result = await categoriesService.createCategory(
      req.user.id,
      req.body as CreateCategoryInput,
    );
    res.status(201).json(result);
  },

  async deleteCategory(req: Request, res: Response): Promise<void> {
    if (!req.user) throw new UnauthorizedError();
    await categoriesService.deleteCategory(
      req.user.id,
      req.params.id as string,
    );
    res.status(204).send();
  },

  async listRules(req: Request, res: Response): Promise<void> {
    if (!req.user) throw new UnauthorizedError();
    const result = await categoriesService.listRules(req.user.id);
    res.status(200).json(result);
  },

  async createRule(req: Request, res: Response): Promise<void> {
    if (!req.user) throw new UnauthorizedError();
    const result = await categoriesService.createRule(
      req.user.id,
      req.body as CreateRuleInput,
    );
    res.status(201).json(result);
  },

  async deleteRule(req: Request, res: Response): Promise<void> {
    if (!req.user) throw new UnauthorizedError();
    await categoriesService.deleteRule(req.user.id, req.params.id as string);
    res.status(204).send();
  },
};
