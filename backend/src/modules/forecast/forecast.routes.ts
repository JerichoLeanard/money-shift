import { Router } from "express";
import { requireAuth } from "../../middleware/auth";
import { validate } from "../../middleware/validate";
import { asyncHandler } from "../../shared/asyncHandler";
import { forecastController } from "./forecast.controller";
import {
  baselineForecastQuerySchema,
  simulateForecastSchema,
} from "./forecast.schema";

export const forecastRouter = Router();

forecastRouter.use(requireAuth);

forecastRouter.get(
  "/",
  validate(baselineForecastQuerySchema, "query"),
  asyncHandler(forecastController.baseline),
);
forecastRouter.post(
  "/simulate",
  validate(simulateForecastSchema),
  asyncHandler(forecastController.simulate),
);
