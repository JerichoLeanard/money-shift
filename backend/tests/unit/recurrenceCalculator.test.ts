import { describe, expect, it } from "vitest";
import {
  clampMonthlyDate,
  daysInMonth,
  generateOccurrencesInRange,
  RecurrenceRuleSpec,
} from "../../src/domain/recurrenceCalculator";

describe("recurrenceCalculator domain engine", () => {
  describe("daysInMonth & clampMonthlyDate", () => {
    it("handles 28/29/30/31-day months including leap years and century non-leap years", () => {
      expect(daysInMonth(2025, 2)).toBe(28);
      expect(daysInMonth(2024, 2)).toBe(29);
      expect(daysInMonth(2028, 2)).toBe(29);
      expect(daysInMonth(2100, 2)).toBe(28);
      expect(daysInMonth(2000, 2)).toBe(29);
      expect(daysInMonth(2026, 4)).toBe(30);
      expect(daysInMonth(2026, 1)).toBe(31);
    });

    it("clamps anchorDay 31 to month-end without overflowing into the next month", () => {
      expect(clampMonthlyDate(2026, 1, 31)).toBe("2026-01-31");
      expect(clampMonthlyDate(2026, 2, 31)).toBe("2026-02-28");
      expect(clampMonthlyDate(2028, 2, 31)).toBe("2028-02-29");
      expect(clampMonthlyDate(2026, 4, 31)).toBe("2026-04-30");
      expect(clampMonthlyDate(2026, 5, 31)).toBe("2026-05-31");
    });
  });

  describe("generateOccurrencesInRange", () => {
    it("applies Edge Case A clamping across year boundaries and snaps back to the 31st", () => {
      const rule: RecurrenceRuleSpec = {
        cadence: "MONTHLY",
        anchorDay: 31,
        startDate: "2025-12-31",
        endDate: null,
        isActive: true,
      };

      expect(generateOccurrencesInRange(rule, "2025-12-01", "2026-05-31")).toEqual([
        "2025-12-31",
        "2026-01-31",
        "2026-02-28",
        "2026-03-31",
        "2026-04-30",
        "2026-05-31",
      ]);
    });

    it("lands on Feb 29 in a leap year for anchorDay 31", () => {
      const rule: RecurrenceRuleSpec = {
        cadence: "MONTHLY",
        anchorDay: 31,
        startDate: "2028-01-01",
        endDate: null,
        isActive: true,
      };

      expect(generateOccurrencesInRange(rule, "2028-01-01", "2028-03-31")).toEqual([
        "2028-01-31",
        "2028-02-29",
        "2028-03-31",
      ]);
    });

    it("respects isActive=false, startDate, endDate, and inclusive range boundaries", () => {
      const inactive: RecurrenceRuleSpec = {
        cadence: "MONTHLY",
        anchorDay: 15,
        startDate: "2026-01-01",
        endDate: null,
        isActive: false,
      };
      expect(generateOccurrencesInRange(inactive, "2026-01-01", "2026-12-31")).toEqual([]);

      const bounded: RecurrenceRuleSpec = {
        cadence: "MONTHLY",
        anchorDay: 15,
        startDate: "2026-02-15",
        endDate: "2026-04-14",
        isActive: true,
      };
      expect(generateOccurrencesInRange(bounded, "2026-01-01", "2026-06-30")).toEqual([
        "2026-02-15",
        "2026-03-15",
      ]);
    });

    it("fast-forwards WEEKLY rules accurately when startDate precedes rangeStart", () => {
      const weekly: RecurrenceRuleSpec = {
        cadence: "WEEKLY",
        anchorDay: 2,
        startDate: "2026-01-02",
        endDate: null,
        isActive: true,
      };

      expect(generateOccurrencesInRange(weekly, "2026-02-10", "2026-03-10")).toEqual([
        "2026-02-13",
        "2026-02-20",
        "2026-02-27",
        "2026-03-06",
      ]);
    });

    it("steps BIWEEKLY rules across leap day without UTC date drift", () => {
      const biweekly: RecurrenceRuleSpec = {
        cadence: "BIWEEKLY",
        anchorDay: 1,
        startDate: "2028-02-01",
        endDate: null,
        isActive: true,
      };

      expect(generateOccurrencesInRange(biweekly, "2028-02-01", "2028-03-20")).toEqual([
        "2028-02-01",
        "2028-02-15",
        "2028-02-29",
        "2028-03-14",
      ]);
    });
  });
});
