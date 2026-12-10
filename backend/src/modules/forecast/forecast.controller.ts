import { Request, Response } from "express";
import { UnauthorizedError } from "../../shared/errors";
import {
  BaselineForecastQuery,
  SimulateForecastInput,
} from "./forecast.schema";
import { forecastService } from "./forecast.service";

export const forecastController = {
  async baseline(req: Request, res: Response): Promise<void> {
    if (!req.user) throw new UnauthorizedError();
    const query = req.query as unknown as BaselineForecastQuery;
    const result = await forecastService.getBaselineForecast(
      req.user.id,
      query.months,
      query.startMonth,
    );
    res.status(200).json(result);
  },

  async simulate(req: Request, res: Response): Promise<void> {
    if (!req.user) throw new UnauthorizedError();
    const result = await forecastService.simulateWhatIf(
      req.user.id,
      req.body as SimulateForecastInput,
    );
    res.status(200).json(result);
  },
};
