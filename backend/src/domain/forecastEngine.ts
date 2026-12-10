import {
  daysInMonth,
  formatIsoDate,
  generateOccurrencesInRange,
  RecurrenceRuleSpec,
} from "./recurrenceCalculator";

export interface ForecastRecurringRule extends RecurrenceRuleSpec {
  id: string;
  type: "INCOME" | "EXPENSE";
  amountMinor: number;
}

export interface WhatIfPurchase {
  monthOffset: number; // 1 = first projected month, 2 = second, etc.
  amountMinor: number;
  label: string;
}

export interface WhatIfScenario {
  oneTimePurchases?: WhatIfPurchase[];
  luxuryReductionPct?: number; // 0 to 100
}

export interface ForecastInput {
  startMonth: string; // YYYY-MM (first projected month)
  months: 3 | 6 | 12;
  startingLiquidBalanceMinor: number;
  recurringRules: ForecastRecurringRule[];
  avgVariableEssentialMinor: number;
  avgVariableLuxuryMinor: number;
  historicalMonthsUsed: number;
  scenario?: WhatIfScenario;
}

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

export interface ForecastResult {
  startMonth: string;
  months: 3 | 6 | 12;
  startingLiquidBalanceMinor: number;
  historicalMonthsUsed: number;
  confidenceLevel: "LOW" | "MEDIUM" | "HIGH";
  warning: string | null;
  summary: ForecastSummary;
  projections: ForecastMonthPoint[];
}

function addMonths(
  monthKey: string,
  offset: number,
): { year: number; month: number; key: string } {
  const [y, m] = monthKey.split("-").map(Number);
  const totalMonths = y * 12 + (m - 1) + offset;
  const year = Math.floor(totalMonths / 12);
  const month = (totalMonths % 12) + 1;
  return {
    year,
    month,
    key: `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}`,
  };
}

// HANDS-ON EXERCISE (Step 5.5): Implement summarizeProjection below.
export function summarizeProjection(
  projections: ForecastMonthPoint[],
): ForecastSummary {
  let lowestPoint = projections[0];
  let firstDeficitMonth: string | null = null;

  for (const point of projections) {
    if (point.endingBalanceMinor < lowestPoint.endingBalanceMinor) {
      lowestPoint = point;
    }
    if (firstDeficitMonth === null && point.endingBalanceMinor < 0) {
      firstDeficitMonth = point.monthKey;
    }
  }

  return {
    lowestProjectedBalanceMinor: lowestPoint.endingBalanceMinor,
    lowestBalanceMonth: lowestPoint.monthKey,
    hasNegativeRunway: firstDeficitMonth !== null,
    firstDeficitMonth,
  };
}

export function runCashflowForecast(input: ForecastInput): ForecastResult {
  const luxuryReductionPct = input.scenario?.luxuryReductionPct ?? 0;
  const purchases = input.scenario?.oneTimePurchases ?? [];

  const adjustedLuxuryMinor = Math.round(
    (input.avgVariableLuxuryMinor * (100 - luxuryReductionPct)) / 100,
  );

  const projections: ForecastMonthPoint[] = [];
  let runningBalance = input.startingLiquidBalanceMinor;

  for (let i = 0; i < input.months; i += 1) {
    const monthOffset = i + 1;
    const { year, month, key: monthKey } = addMonths(input.startMonth, i);
    const rangeStart = formatIsoDate(year, month, 1);
    const rangeEnd = formatIsoDate(year, month, daysInMonth(year, month));

    let recurringIncomeMinor = 0;
    let recurringExpenseMinor = 0;

    for (const rule of input.recurringRules) {
      const occurrences = generateOccurrencesInRange(
        rule,
        rangeStart,
        rangeEnd,
      );
      const total = occurrences.length * rule.amountMinor;
      if (rule.type === "INCOME") {
        recurringIncomeMinor += total;
      } else {
        recurringExpenseMinor += total;
      }
    }

    const simulatedPurchaseMinor = purchases
      .filter((p) => p.monthOffset === monthOffset)
      .reduce((sum, p) => sum + p.amountMinor, 0);

    const netChangeMinor =
      recurringIncomeMinor -
      recurringExpenseMinor -
      input.avgVariableEssentialMinor -
      adjustedLuxuryMinor -
      simulatedPurchaseMinor;

    const endingBalanceMinor = runningBalance + netChangeMinor;

    projections.push({
      monthKey,
      monthOffset,
      startingBalanceMinor: runningBalance,
      recurringIncomeMinor,
      recurringExpenseMinor,
      variableEssentialMinor: input.avgVariableEssentialMinor,
      variableLuxuryMinor: adjustedLuxuryMinor,
      simulatedPurchaseMinor,
      netChangeMinor,
      endingBalanceMinor,
    });

    runningBalance = endingBalanceMinor;
  }

  // Edge Case B: Zero-history fallback metadata
  let confidenceLevel: "LOW" | "MEDIUM" | "HIGH" = "HIGH";
  let warning: string | null = null;

  if (input.historicalMonthsUsed === 0) {
    confidenceLevel = "LOW";
    warning =
      "No historical variable spending yet; projection reflects only opening liquid balance and scheduled recurring rules.";
  } else if (input.historicalMonthsUsed < 3) {
    confidenceLevel = "MEDIUM";
    warning = `Based on ${input.historicalMonthsUsed} month(s) of variable spending history; accuracy improves after 3 months.`;
  }

  return {
    startMonth: input.startMonth,
    months: input.months,
    startingLiquidBalanceMinor: input.startingLiquidBalanceMinor,
    historicalMonthsUsed: input.historicalMonthsUsed,
    confidenceLevel,
    warning,
    summary: summarizeProjection(projections),
    projections,
  };
}
