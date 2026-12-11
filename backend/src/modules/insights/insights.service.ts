import crypto from "node:crypto";
import { ValidationError } from "../../shared/errors";
import { accountsRepository } from "../accounts/accounts.repository";
import { authRepository } from "../auth/auth.repository";
import { budgetsService } from "../budgets/budgets.service";
import { forecastService } from "../forecast/forecast.service";
import {
  AnonymizedFinancialSnapshot,
  generateAdvisorInsight,
} from "./insights.provider";
import { insightsRepository } from "./insights.repository";

const REFRESH_COOLDOWN_MS = 60 * 1000;

function minorToMajorFixed(minor: number): string {
  const sign = minor < 0 ? "-" : "";
  const abs = Math.abs(Math.trunc(minor));
  const whole = Math.floor(abs / 100);
  const cents = String(abs % 100).padStart(2, "0");
  return `${sign}${whole}.${cents}`;
}

async function buildAnonymizedSnapshot(
  userId: string,
  monthKey: string,
): Promise<{ snapshot: AnonymizedFinancialSnapshot; dataHash: string }> {
  const [user, accounts, analytics, forecast12] = await Promise.all([
    authRepository.findById(userId),
    accountsRepository.listByUser(userId),
    budgetsService.getMonthlyAnalytics(userId, monthKey),
    forecastService.getBaselineForecast(userId, 12),
  ]);

  const currencyCode = user?.currency_code ?? "PHP";
  const liquidBalanceMinor = accounts
    .filter((a) => a.is_liquid)
    .reduce((sum, a) => sum + a.current_balance_minor, 0);

  const savingsRatePct =
    analytics.totals.incomeMinor > 0
      ? Math.round(
          (analytics.totals.netSavingsMinor / analytics.totals.incomeMinor) *
            100,
        )
      : null;

  const p3 = forecast12.projections[2] ?? null;
  const p6 = forecast12.projections[5] ?? null;
  const p12 = forecast12.projections[11] ?? null;

  const snapshot: AnonymizedFinancialSnapshot = {
    currencyCode,
    monthKey: analytics.monthKey,
    liquidBalanceMajor: minorToMajorFixed(liquidBalanceMinor),
    monthlyTotals: {
      incomeMajor: minorToMajorFixed(analytics.totals.incomeMinor),
      totalExpenseMajor: minorToMajorFixed(analytics.totals.totalExpenseMinor),
      essentialMajor: minorToMajorFixed(analytics.totals.essentialMinor),
      luxuryMajor: minorToMajorFixed(analytics.totals.luxuryMinor),
      uncategorizedMajor: minorToMajorFixed(
        analytics.totals.uncategorizedExpenseMinor,
      ),
      netSavingsMajor: minorToMajorFixed(analytics.totals.netSavingsMinor),
      savingsRatePct,
      essentialSharePct: analytics.totals.essentialSharePct,
      luxurySharePct: analytics.totals.luxurySharePct,
      expenseMomChangePct: analytics.totals.expenseMomChangePct,
    },
    budgetAlerts: analytics.categories
      .filter(
        (
          c,
        ): c is typeof c & {
          pctUsed: number;
          status: "WARNING" | "EXCEEDED";
        } =>
          c.pctUsed !== null &&
          (c.status === "WARNING" || c.status === "EXCEEDED"),
      )
      .map((c) => ({
        categoryName: c.categoryName,
        spendingClass: c.spendingClass,
        pctUsed: c.pctUsed,
        status: c.status,
      })),
    forecastOutlook: {
      confidenceLevel: forecast12.confidenceLevel,
      historicalMonthsUsed: forecast12.historicalMonthsUsed,
      hasNegativeRunway: forecast12.summary.hasNegativeRunway,
      firstDeficitMonth: forecast12.summary.firstDeficitMonth,
      month3EndingMajor: p3 ? minorToMajorFixed(p3.endingBalanceMinor) : null,
      month6EndingMajor: p6 ? minorToMajorFixed(p6.endingBalanceMinor) : null,
      month12EndingMajor: p12
        ? minorToMajorFixed(p12.endingBalanceMinor)
        : null,
    },
  };

  const dataHash = crypto
    .createHash("sha256")
    .update(JSON.stringify(snapshot))
    .digest("hex");

  return { snapshot, dataHash };
}

export const insightsService = {
  async getMonthlyInsight(
    userId: string,
    monthInput?: string,
    forceRefresh = false,
  ) {
    const monthKey = monthInput ?? new Date().toISOString().slice(0, 7);
    const existing = await insightsRepository.findByUserAndMonth(
      userId,
      monthKey,
    );

    if (forceRefresh && existing) {
      const elapsedMs = Date.now() - new Date(existing.updated_at).getTime();
      if (elapsedMs < REFRESH_COOLDOWN_MS) {
        const waitSec = Math.ceil((REFRESH_COOLDOWN_MS - elapsedMs) / 1000);
        throw new ValidationError(
          `Please wait ${waitSec}s before refreshing insights again.`,
        );
      }
    }

    const { snapshot, dataHash } = await buildAnonymizedSnapshot(
      userId,
      monthKey,
    );

    if (!forceRefresh && existing && existing.data_hash === dataHash) {
      return {
        monthKey,
        cached: true,
        provider: existing.provider,
        model: existing.model,
        updatedAt: existing.updated_at,
        insight: existing.payload_json,
      };
    }

    const generated = await generateAdvisorInsight(snapshot);
    const saved = await insightsRepository.upsert({
      userId,
      monthKey,
      dataHash,
      provider: generated.provider,
      model: generated.model,
      payload: generated.payload,
    });

    return {
      monthKey,
      cached: false,
      provider: saved.provider,
      model: saved.model,
      updatedAt: saved.updated_at,
      insight: saved.payload_json,
      ...(generated.fallbackReason ? { notice: generated.fallbackReason } : {}),
    };
  },
};
