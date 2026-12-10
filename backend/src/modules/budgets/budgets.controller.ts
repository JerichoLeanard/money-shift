import { Request, Response } from "express";
import { UnauthorizedError } from "../../shared/errors";
import { MonthlyAnalyticsQuery, UpsertBudgetInput } from "./budgets.schema";
import { budgetsService } from "./budgets.service";

export const budgetsController = {
  async upsert(req: Request, res: Response): Promise<void> {
    if (!req.user) throw new UnauthorizedError();
    const result = await budgetsService.upsertBudget(
      req.user.id,
      req.body as UpsertBudgetInput,
    );
    res.status(200).json(result);
  },

  async monthlyAnalytics(req: Request, res: Response): Promise<void> {
    if (!req.user) throw new UnauthorizedError();
    const query = req.query as unknown as MonthlyAnalyticsQuery;
    const result = await budgetsService.getMonthlyAnalytics(
      req.user.id,
      query.month,
    );
    res.status(200).json(result);
  },
};
