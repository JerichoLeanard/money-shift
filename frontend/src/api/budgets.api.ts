import { apiRequest } from "./client";
import type { SpendingClass } from "./categories.api";

export type BudgetStatus = "NO_CAP" | "OK" | "WARNING" | "EXCEEDED";

export interface BudgetCapDto {
  id: string;
  category_id: string;
  category_name: string;
  spending_class: SpendingClass | null;
  month_key: string;
  limit_minor: number;
}

export interface UpsertBudgetInput {
  categoryId: string;
  monthKey: string;
  limitMinor: number;
}

export interface UpsertBudgetResponse {
  budget: BudgetCapDto;
}

export interface MonthlyAnalyticsTotals {
  incomeMinor: number;
  essentialMinor: number;
  luxuryMinor: number;
  uncategorizedExpenseMinor: number;
  totalExpenseMinor: number;
  netSavingsMinor: number;
  essentialSharePct: number;
  luxurySharePct: number;
  expenseMomChangePct: number | null;
}

export interface MonthlyCategoryAnalytics {
  categoryId: string | null;
  categoryName: string;
  spendingClass: SpendingClass | null;
  spentMinor: number;
  limitMinor: number | null;
  pctUsed: number | null;
  status: BudgetStatus;
}

export interface MonthlyAnalyticsResponse {
  monthKey: string;
  totals: MonthlyAnalyticsTotals;
  categories: MonthlyCategoryAnalytics[];
}

export const budgetsApi = {
  
  upsertBudget(input: UpsertBudgetInput): Promise<UpsertBudgetResponse> {
    return apiRequest<UpsertBudgetResponse>("/budgets", {
      method: "PUT",
      body: JSON.stringify(input),
    });
  },

  getMonthlyAnalytics(monthKey?: string): Promise<MonthlyAnalyticsResponse> {
    const query = monthKey ? `?month=${encodeURIComponent(monthKey)}` : "";
    return apiRequest<MonthlyAnalyticsResponse>(`/analytics/monthly${query}`, {
      method: "GET",
    });
  },
};
