import { NotFoundError, ValidationError } from "../../shared/errors";
import { alertsRepository } from "../alerts/alerts.repository";
import { categoriesRepository } from "../categories/categories.repository";
import { budgetsRepository } from "./budgets.repository";
import { UpsertBudgetInput } from "./budgets.schema";

function previousMonthKey(monthKey: string): string {
  const [y, m] = monthKey.split("-").map(Number);
  if (m === 1) return `${y - 1}-12`;
  return `${y}-${String(m - 1).padStart(2, "0")}`;
}

export const budgetsService = {
  async upsertBudget(userId: string, input: UpsertBudgetInput) {
    const category = await categoriesRepository.findCategoryByIdAndUser(
      input.categoryId,
      userId,
    );
    if (!category) {
      throw new NotFoundError("Category not found");
    }
    if (category.kind !== "EXPENSE") {
      throw new ValidationError(
        "Budget caps can only be set on EXPENSE categories",
      );
    }

    const budget = await budgetsRepository.upsertBudget({
      userId,
      categoryId: input.categoryId,
      monthKey: input.monthKey,
      limitMinor: input.limitMinor,
    });

    return { budget };
  },

  async getMonthlyAnalytics(userId: string, monthInput?: string) {
    const monthKey = monthInput ?? new Date().toISOString().slice(0, 7);
    const prevKey = previousMonthKey(monthKey);

    const [totals, prevTotals, breakdown] = await Promise.all([
      budgetsRepository.getMonthlyTotals(userId, monthKey),
      budgetsRepository.getMonthlyTotals(userId, prevKey),
      budgetsRepository.getMonthlyCategoryBreakdown(userId, monthKey),
    ]);

    const totalExpenseMinor =
      totals.essential_minor +
      totals.luxury_minor +
      totals.uncategorized_expense_minor;
    const prevTotalExpenseMinor =
      prevTotals.essential_minor +
      prevTotals.luxury_minor +
      prevTotals.uncategorized_expense_minor;
    const netSavingsMinor = totals.income_minor - totalExpenseMinor;

    const essentialSharePct =
      totalExpenseMinor > 0
        ? Math.round((totals.essential_minor / totalExpenseMinor) * 100)
        : 0;
    const luxurySharePct =
      totalExpenseMinor > 0
        ? Math.round((totals.luxury_minor / totalExpenseMinor) * 100)
        : 0;
    const expenseMomChangePct =
      prevTotalExpenseMinor > 0
        ? Math.round(
            ((totalExpenseMinor - prevTotalExpenseMinor) /
              prevTotalExpenseMinor) *
              100,
          )
        : null;

    const categories = [];
    for (const item of breakdown) {
      const pctUsed =
        item.limit_minor && item.limit_minor > 0
          ? Math.round((item.spent_minor / item.limit_minor) * 100)
          : null;

      let status: "NO_CAP" | "OK" | "WARNING" | "EXCEEDED" = "NO_CAP";
      if (pctUsed !== null) {
        if (pctUsed >= 100) status = "EXCEEDED";
        else if (pctUsed >= 80) status = "WARNING";
        else status = "OK";
      }

      // FR-10/FR-11: Idempotently generate in-app threshold alerts
      if (
        item.category_id &&
        item.limit_minor &&
        (status === "WARNING" || status === "EXCEEDED")
      ) {
        await alertsRepository.createIfNotExists({
          userId,
          type: status === "EXCEEDED" ? "BUDGET_EXCEEDED" : "BUDGET_WARNING",
          severity: status === "EXCEEDED" ? "CRITICAL" : "WARNING",
          message: `${item.category_name} reached ${pctUsed}% of its monthly cap for ${monthKey}.`,
          contextKey: `budget:${monthKey}:${item.category_id}:${status.toLowerCase()}`,
        });
      }

      categories.push({
        categoryId: item.category_id,
        categoryName: item.category_name,
        spendingClass: item.spending_class,
        spentMinor: item.spent_minor,
        limitMinor: item.limit_minor,
        pctUsed,
        status,
      });
    }

    return {
      monthKey,
      totals: {
        incomeMinor: totals.income_minor,
        essentialMinor: totals.essential_minor,
        luxuryMinor: totals.luxury_minor,
        uncategorizedExpenseMinor: totals.uncategorized_expense_minor,
        totalExpenseMinor,
        netSavingsMinor,
        essentialSharePct,
        luxurySharePct,
        expenseMomChangePct,
      },
      categories,
    };
  },
};
