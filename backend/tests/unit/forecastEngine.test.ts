import { describe, expect, it } from "vitest";
import {
  ForecastInput,
  ForecastMonthPoint,
  runCashflowForecast,
  summarizeProjection,
} from "../../src/domain/forecastEngine";

function makePoint(
  monthKey: string,
  monthOffset: number,
  endingBalanceMinor: number,
): ForecastMonthPoint {
  return {
    monthKey,
    monthOffset,
    startingBalanceMinor: 0,
    recurringIncomeMinor: 0,
    recurringExpenseMinor: 0,
    variableEssentialMinor: 0,
    variableLuxuryMinor: 0,
    simulatedPurchaseMinor: 0,
    netChangeMinor: 0,
    endingBalanceMinor,
  };
}

describe("forecastEngine domain engine", () => {
  describe("summarizeProjection", () => {
    it("treats an exact zero balance as non-negative runway", () => {
      const summary = summarizeProjection([
        makePoint("2026-01", 1, 10000),
        makePoint("2026-02", 2, 0),
        makePoint("2026-03", 3, 5000),
      ]);

      expect(summary).toEqual({
        lowestProjectedBalanceMinor: 0,
        lowestBalanceMonth: "2026-02",
        hasNegativeRunway: false,
        firstDeficitMonth: null,
      });
    });

    it("distinguishes firstDeficitMonth from a deeper lowestBalanceMonth later in the horizon", () => {
      const summary = summarizeProjection([
        makePoint("2026-01", 1, 5000),
        makePoint("2026-02", 2, -1000),
        makePoint("2026-03", 3, -7500),
        makePoint("2026-04", 4, -2000),
      ]);

      expect(summary).toEqual({
        lowestProjectedBalanceMinor: -7500,
        lowestBalanceMonth: "2026-03",
        hasNegativeRunway: true,
        firstDeficitMonth: "2026-02",
      });
    });
  });

  describe("runCashflowForecast", () => {
    it("handles Edge Case B zero-history fallback and confidence thresholds without NaN", () => {
      const zeroHistory = runCashflowForecast({
        startMonth: "2026-06",
        months: 3,
        startingLiquidBalanceMinor: 100000,
        recurringRules: [],
        avgVariableEssentialMinor: 0,
        avgVariableLuxuryMinor: 0,
        historicalMonthsUsed: 0,
      });

      expect(zeroHistory.confidenceLevel).toBe("LOW");
      expect(zeroHistory.warning).toContain("No historical variable spending");
      expect(zeroHistory.projections.map((p) => p.endingBalanceMinor)).toEqual([
        100000, 100000, 100000,
      ]);

      const twoMonthsHistory = runCashflowForecast({
        startMonth: "2026-06",
        months: 3,
        startingLiquidBalanceMinor: 100000,
        recurringRules: [],
        avgVariableEssentialMinor: 10000,
        avgVariableLuxuryMinor: 5000,
        historicalMonthsUsed: 2,
      });

      expect(twoMonthsHistory.confidenceLevel).toBe("MEDIUM");
      expect(twoMonthsHistory.warning).toContain("2 month(s)");
    });

    it("compounds balances across year boundaries, honors clamped bills, and ignores inactive rules", () => {
      const result = runCashflowForecast({
        startMonth: "2026-11",
        months: 3,
        startingLiquidBalanceMinor: 500000,
        recurringRules: [
          {
            id: "salary",
            type: "INCOME",
            amountMinor: 300000,
            cadence: "MONTHLY",
            anchorDay: 15,
            startDate: "2026-01-15",
            endDate: null,
            isActive: true,
          },
          {
            id: "rent",
            type: "EXPENSE",
            amountMinor: 100000,
            cadence: "MONTHLY",
            anchorDay: 31,
            startDate: "2026-01-31",
            endDate: null,
            isActive: true,
          },
          {
            id: "paused-sub",
            type: "EXPENSE",
            amountMinor: 999999,
            cadence: "MONTHLY",
            anchorDay: 1,
            startDate: "2026-01-01",
            endDate: null,
            isActive: false,
          },
        ],
        avgVariableEssentialMinor: 50000,
        avgVariableLuxuryMinor: 25000,
        historicalMonthsUsed: 3,
      });

      expect(result.confidenceLevel).toBe("HIGH");
      expect(result.warning).toBeNull();
      expect(result.projections.map((p) => p.monthKey)).toEqual([
        "2026-11",
        "2026-12",
        "2027-01",
      ]);
      expect(result.projections.map((p) => p.endingBalanceMinor)).toEqual([
        625000, 750000, 875000,
      ]);
      expect(result.projections[1].startingBalanceMinor).toBe(625000);
      expect(result.summary).toEqual({
        lowestProjectedBalanceMinor: 625000,
        lowestBalanceMonth: "2026-11",
        hasNegativeRunway: false,
        firstDeficitMonth: null,
      });
    });

    it("counts exact calendar occurrences for WEEKLY rules (5-occurrence vs 4-occurrence months)", () => {
      const result = runCashflowForecast({
        startMonth: "2026-05",
        months: 3,
        startingLiquidBalanceMinor: 0,
        recurringRules: [
          {
            id: "weekly-freelance",
            type: "INCOME",
            amountMinor: 100000,
            cadence: "WEEKLY",
            anchorDay: 1,
            startDate: "2026-05-01",
            endDate: null,
            isActive: true,
          },
        ],
        avgVariableEssentialMinor: 0,
        avgVariableLuxuryMinor: 0,
        historicalMonthsUsed: 3,
      });

      // May 2026: 1,8,15,22,29 (5); Jun 2026: 5,12,19,26 (4); Jul 2026: 3,10,17,24,31 (5)
      expect(result.projections.map((p) => p.recurringIncomeMinor)).toEqual([
        500000, 400000, 500000,
      ]);
      expect(result.projections[2].endingBalanceMinor).toBe(1400000);
    });

    it("applies What-If luxury cuts and stacked one-time purchases without mutating baseline inputs", () => {
      const baseInput: ForecastInput = {
        startMonth: "2026-06",
        months: 3,
        startingLiquidBalanceMinor: 2000000,
        recurringRules: [
          {
            id: "salary",
            type: "INCOME",
            amountMinor: 3000000,
            cadence: "MONTHLY",
            anchorDay: 15,
            startDate: "2026-01-15",
            endDate: null,
            isActive: true,
          },
          {
            id: "rent",
            type: "EXPENSE",
            amountMinor: 1500000,
            cadence: "MONTHLY",
            anchorDay: 1,
            startDate: "2026-01-01",
            endDate: null,
            isActive: true,
          },
        ],
        avgVariableEssentialMinor: 500000,
        avgVariableLuxuryMinor: 800000,
        historicalMonthsUsed: 3,
      };

      const simulated = runCashflowForecast({
        ...baseInput,
        scenario: {
          luxuryReductionPct: 25,
          oneTimePurchases: [
            { monthOffset: 2, amountMinor: 2500000, label: "Laptop" },
            { monthOffset: 2, amountMinor: 500000, label: "Desk Setup" },
          ],
        },
      });

      expect(simulated.projections.map((p) => p.variableLuxuryMinor)).toEqual([
        600000, 600000, 600000,
      ]);
      expect(simulated.projections[1].simulatedPurchaseMinor).toBe(3000000);
      expect(simulated.projections.map((p) => p.endingBalanceMinor)).toEqual([
        2400000, -200000, 200000,
      ]);
      expect(simulated.summary).toEqual({
        lowestProjectedBalanceMinor: -200000,
        lowestBalanceMonth: "2026-07",
        hasNegativeRunway: true,
        firstDeficitMonth: "2026-07",
      });

      const baseline = runCashflowForecast(baseInput);
      expect(baseline.projections.map((p) => p.endingBalanceMinor)).toEqual([
        2200000, 2400000, 2600000,
      ]);
    });
  });
});
