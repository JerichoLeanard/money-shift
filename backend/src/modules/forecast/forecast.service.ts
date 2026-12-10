import { runCashflowForecast } from "../../domain/forecastEngine";
import { forecastRepository } from "./forecast.repository";
import { SimulateForecastInput } from "./forecast.schema";

function nextMonthKey(): string {
  const now = new Date();
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth() + 2; // 1-based next month
  if (month === 13) return `${year + 1}-01`;
  return `${year}-${String(month).padStart(2, "0")}`;
}

export const forecastService = {
  async getBaselineForecast(
    userId: string,
    months: 3 | 6 | 12,
    startMonthInput?: string,
  ) {
    const snapshot = await forecastRepository.loadUserSnapshot(userId);
    const startMonth = startMonthInput ?? nextMonthKey();

    return runCashflowForecast({
      startMonth,
      months,
      startingLiquidBalanceMinor: snapshot.liquidBalanceMinor,
      recurringRules: snapshot.recurringRules,
      avgVariableEssentialMinor: snapshot.avgVariableEssentialMinor,
      avgVariableLuxuryMinor: snapshot.avgVariableLuxuryMinor,
      historicalMonthsUsed: snapshot.historicalMonthsUsed,
    });
  },

  async simulateWhatIf(userId: string, input: SimulateForecastInput) {
    const snapshot = await forecastRepository.loadUserSnapshot(userId);
    const startMonth = input.startMonth ?? nextMonthKey();

    const baseParams = {
      startMonth,
      months: input.months,
      startingLiquidBalanceMinor: snapshot.liquidBalanceMinor,
      recurringRules: snapshot.recurringRules,
      avgVariableEssentialMinor: snapshot.avgVariableEssentialMinor,
      avgVariableLuxuryMinor: snapshot.avgVariableLuxuryMinor,
      historicalMonthsUsed: snapshot.historicalMonthsUsed,
    };

    const baseline = runCashflowForecast(baseParams);
    const simulated = runCashflowForecast({
      ...baseParams,
      scenario: {
        luxuryReductionPct: input.luxuryReductionPct,
        oneTimePurchases: input.oneTimePurchases,
      },
    });

    return { baseline, simulated };
  },
};
