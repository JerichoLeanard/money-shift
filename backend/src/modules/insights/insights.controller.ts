import { Request, Response } from "express";
import { UnauthorizedError } from "../../shared/errors";
import { MonthlyInsightQuery, RefreshInsightBody } from "./insights.schema";
import { insightsService } from "./insights.service";

export const insightsController = {
  async getMonthly(req: Request, res: Response): Promise<void> {
    if (!req.user) throw new UnauthorizedError();
    const query = req.query as unknown as MonthlyInsightQuery;
    const result = await insightsService.getMonthlyInsight(
      req.user.id,
      query.month,
      false,
    );
    res.status(200).json(result);
  },

  async refreshMonthly(req: Request, res: Response): Promise<void> {
    if (!req.user) throw new UnauthorizedError();
    const body = req.body as RefreshInsightBody;
    const result = await insightsService.getMonthlyInsight(
      req.user.id,
      body.monthKey,
      true,
    );
    res.status(200).json(result);
  },
};
