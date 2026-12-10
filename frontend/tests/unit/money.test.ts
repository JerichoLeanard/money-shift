import { describe, expect, it } from "vitest";
import {
  addMinorUnits,
  formatMinorToCurrency,
  getCurrencySymbol,
  MAX_SAFE_BIGINT,
  parseMajorToMinor,
  parseMajorToSafeInteger,
  subtractMinorUnits,
  toBigIntMinor,
} from "../../src/utils/money";

describe("frontend money utilities (NFR-01 exact integer precision)", () => {
  describe("toBigIntMinor", () => {
    it("converts safe integers, integer strings, and bigints losslessly", () => {
      expect(toBigIntMinor(15050)).toBe(15050n);
      expect(toBigIntMinor(" -750000 ")).toBe(-750000n);
      expect(toBigIntMinor(9007199254740993n)).toBe(9007199254740993n);
    });

    it("throws on floating-point numbers, unsafe integers, and non-integer strings", () => {
      expect(() => toBigIntMinor(19.99)).toThrow(RangeError);
      expect(() => toBigIntMinor(Number.MAX_SAFE_INTEGER + 1)).toThrow(
        RangeError,
      );
      expect(() => toBigIntMinor("12.34")).toThrow(
        "Invalid integer minor-unit string",
      );
      expect(() => toBigIntMinor("abc")).toThrow(
        "Invalid integer minor-unit string",
      );
      expect(() => toBigIntMinor("")).toThrow(
        "Invalid integer minor-unit string",
      );
    });
  });

  describe("formatMinorToCurrency & getCurrencySymbol", () => {
    it("formats positive, zero, sub-peso, and negative PHP centavo values accurately", () => {
      expect(formatMinorToCurrency(4190000, "PHP")).toBe("₱41,900.00");
      expect(formatMinorToCurrency(0, "PHP")).toBe("₱0.00");
      expect(formatMinorToCurrency(-750000, "PHP")).toBe("-₱7,500.00");
      expect(formatMinorToCurrency(5, "PHP")).toBe("₱0.05");
      expect(formatMinorToCurrency(-5, "PHP")).toBe("-₱0.05");
    });

    it("supports explicit plus signs on positive deltas without prefixing zero", () => {
      expect(formatMinorToCurrency(125000, "PHP", { showPlusSign: true })).toBe(
        "+₱1,250.00",
      );
      expect(formatMinorToCurrency(0, "PHP", { showPlusSign: true })).toBe(
        "₱0.00",
      );
      expect(formatMinorToCurrency(-5000, "PHP", { showPlusSign: true })).toBe(
        "-₱50.00",
      );
    });

    it("formats bigints exceeding Number.MAX_SAFE_INTEGER without precision loss", () => {
      const hugeCentavos = MAX_SAFE_BIGINT + 100n; // 90,071,992,547,410.91
      expect(formatMinorToCurrency(hugeCentavos, "PHP")).toBe(
        "₱90,071,992,547,410.91",
      );
    });

    it("resolves ISO currency symbols and falls back safely for unknown codes", () => {
      expect(getCurrencySymbol("PHP")).toBe("₱");
      expect(getCurrencySymbol("USD")).toBe("$");
      expect(getCurrencySymbol("XYZ")).toBe("XYZ");
      expect(getCurrencySymbol("INVALID")).toBe("INVALID ");
    });
  });

  describe("parseMajorToMinor & parseMajorToSafeInteger", () => {
    it("parses whole numbers, comma-grouped strings, and 1-decimal inputs", () => {
      expect(parseMajorToMinor("500")).toEqual({
        ok: true,
        minor: 50000,
        minorString: "50000",
      });
      expect(parseMajorToMinor(" 1,250.5 ")).toEqual({
        ok: true,
        minor: 125050,
        minorString: "125050",
      });
      expect(parseMajorToSafeInteger("2,500.05")).toBe(250005);
    });

    it("rejects empty inputs, trailing decimals, currency symbols, and scientific notation", () => {
      expect(parseMajorToMinor("   ").ok).toBe(false);
      expect(parseMajorToMinor("12.").ok).toBe(false);
      expect(parseMajorToMinor("1e5").ok).toBe(false);
      expect(parseMajorToMinor("₱100.00").ok).toBe(false);
      expect(parseMajorToSafeInteger("not-a-number")).toBeNull();
    });

    it("enforces allowZero and allowNegative rules (e.g. CREDIT account opening balances)", () => {
      expect(parseMajorToMinor("0.00").ok).toBe(false);
      expect(parseMajorToMinor("0.00", { allowZero: true })).toEqual({
        ok: true,
        minor: 0,
        minorString: "0",
      });

      expect(parseMajorToMinor("-7500.50").ok).toBe(false);
      expect(parseMajorToMinor("-7500.50", { allowNegative: true })).toEqual({
        ok: true,
        minor: -750050,
        minorString: "-750050",
      });
    });
  });

  describe("BigInt arithmetic helpers", () => {
    it("adds and subtracts minor units without floating-point drift", () => {
      expect(addMinorUnits(10, 20)).toBe(30n);
      expect(subtractMinorUnits(3500000, 6000000)).toBe(-2500000n);
    });
  });

  describe("HANDS-ON EXERCISE 1 (Step 7.3B): Financial Precision Regression Guards", () => {
    it("parses floating-point traps ('19.99', '0.29') to exact integer centavos", () => {
      expect(parseMajorToMinor("19.99")).toEqual({
        ok: true,
        minor: 1999,
        minorString: "1999",
      });
      expect(parseMajorToMinor("0.29")).toEqual({
        ok: true,
        minor: 29,
        minorString: "29",
      });
    });

    it("rejects >2 decimal places ('12.345') instead of silently rounding", () => {
      const result = parseMajorToMinor("12.345");
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error).toContain("2 decimal places");
      }
    });

    it("normalizes '-0.00' to positive integer 0 (never -0) when zero and negative are allowed", () => {
      const result = parseMajorToMinor("-0.00", {
        allowNegative: true,
        allowZero: true,
      });
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(Object.is(result.minor, 0)).toBe(true);
        expect(result.minorString).toBe("0");
      }
    });

    it("rejects amounts exceeding Number.MAX_SAFE_INTEGER", () => {
      const result = parseMajorToMinor("90071992547410.00");
      expect(result.ok).toBe(false);
    });
  });
});
