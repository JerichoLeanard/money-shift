import { apiRequest } from "./client";

export type ForecastHorizon = 3 | 6 | 12;
export type ConfidenceLevel = "LOW" | "MEDIUM" | "HIGH";

export interface ForecastMonthPoint {
  monthKey: string;
  monthOffset: number;
  startingBalanceMinor: number;
  recurringIncomeMinor: number;
  recurringExpenseMinor: number;
  variableEssentialMinor: number;
  variableLuxuryMinor: number;
  simulatedPurchaseMinor: number;
  netChangeMinor: number;
  endingBalanceMinor: number;
}

export interface ForecastSummary {
  lowestProjectedBalanceMinor: number;
  lowestBalanceMonth: string;
  hasNegativeRunway: boolean;
  firstDeficitMonth: string | null;
}

export interface ForecastResponse {
  startMonth: string;
  months: ForecastHorizon;
  startingLiquidBalanceMinor: number;
  historicalMonthsUsed: number;
  confidenceLevel: ConfidenceLevel;
  warning: string | null;
  summary: ForecastSummary;
  projections: ForecastMonthPoint[];
}

export interface SimulatePurchaseInput {
  monthOffset: number;
  amountMinor: number;
  label: string;
}

export interface SimulateForecastInput {
  months: ForecastHorizon;
  startMonth?: string;
  luxuryReductionPct: number;
  oneTimePurchases: SimulatePurchaseInput[];
}

export interface SimulateForecastResponse {
  baseline: ForecastResponse;
  simulated: ForecastResponse;
}

export const forecastApi = {
  getBaseline(
    months: ForecastHorizon = 6,
    startMonth?: string,
  ): Promise<ForecastResponse> {
    const params = new URLSearchParams({ months: String(months) });
    if (startMonth) {
      params.set("startMonth", startMonth);
    }
    return apiRequest<ForecastResponse>(`/forecast?${params.toString()}`, {
      method: "GET",
    });
  },

  simulate(input: SimulateForecastInput): Promise<SimulateForecastResponse> {
    return apiRequest<SimulateForecastResponse>("/forecast/simulate", {
      method: "POST",
      body: JSON.stringify(input),
    });
  },
};
