import { apiRequest } from "./client";

export interface StructuredAdvicePayload {
  budgetHealth: string;
  incomeTrajectory: string;
  forecastInterpretation: string;
  actionableAdvice: string[];
}

export interface MonthlyInsightResponse {
  monthKey: string;
  cached: boolean;
  provider: string;
  model: string;
  updatedAt: string;
  insight: StructuredAdvicePayload;
  notice?: string;
}

export const insightsApi = {
  getMonthly(monthKey?: string): Promise<MonthlyInsightResponse> {
    const query = monthKey ? `?month=${encodeURIComponent(monthKey)}` : "";
    return apiRequest<MonthlyInsightResponse>(`/insights/monthly${query}`, {
      method: "GET",
    });
  },

  refreshMonthly(monthKey?: string): Promise<MonthlyInsightResponse> {
    return apiRequest<MonthlyInsightResponse>("/insights/monthly/refresh", {
      method: "POST",
      body: JSON.stringify(monthKey ? { monthKey } : {}),
    });
  },
};
