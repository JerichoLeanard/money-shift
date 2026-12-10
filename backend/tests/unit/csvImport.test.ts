import { describe, expect, it } from "vitest";
import {
  isValidIsoDate,
  parseBankCsv,
  parseSignedDecimalToMinor,
} from "../../src/domain/csvImport";

describe("csvImport domain engine", () => {
  describe("isValidIsoDate", () => {
    it("accepts real calendar dates including valid leap days", () => {
      expect(isValidIsoDate("2026-01-01")).toBe(true);
      expect(isValidIsoDate("2024-02-29")).toBe(true);
      expect(isValidIsoDate("2028-02-29")).toBe(true);
      expect(isValidIsoDate("2000-02-29")).toBe(true);
      expect(isValidIsoDate("2026-12-31")).toBe(true);
    });

    it("rejects impossible calendar dates, non-leap Feb 29, and malformed formats", () => {
      expect(isValidIsoDate("2026-02-30")).toBe(false);
      expect(isValidIsoDate("2025-02-29")).toBe(false);
      expect(isValidIsoDate("2100-02-29")).toBe(false);
      expect(isValidIsoDate("2026-04-31")).toBe(false);
      expect(isValidIsoDate("2026-13-01")).toBe(false);
      expect(isValidIsoDate("2026-00-10")).toBe(false);
      expect(isValidIsoDate("2026-2-5")).toBe(false);
      expect(isValidIsoDate("02-28-2026")).toBe(false);
      expect(isValidIsoDate("")).toBe(false);
    });
  });

  describe("parseSignedDecimalToMinor", () => {
    it("parses signed decimals into exact integer centavos without floating-point drift", () => {
      // 0.29 * 100 and 1.15 * 100 produce imprecise IEEE-754 floats if computed naively
      expect(parseSignedDecimalToMinor("-19.99")).toEqual({
        type: "EXPENSE",
        amountMinor: 1999,
      });
      expect(parseSignedDecimalToMinor("-0.29")).toEqual({
        type: "EXPENSE",
        amountMinor: 29,
      });
      expect(parseSignedDecimalToMinor("+1.15")).toEqual({
        type: "INCOME",
        amountMinor: 115,
      });
      expect(parseSignedDecimalToMinor("+1,250.5")).toEqual({
        type: "INCOME",
        amountMinor: 125050,
      });
      expect(parseSignedDecimalToMinor("300")).toEqual({
        type: "INCOME",
        amountMinor: 30000,
      });
    });

    it("rejects zero, >2 decimal places, currency symbols, non-numeric input, and unsafe integers", () => {
      expect(parseSignedDecimalToMinor("0")).toBeNull();
      expect(parseSignedDecimalToMinor("0.00")).toBeNull();
      expect(parseSignedDecimalToMinor("-0.00")).toBeNull();
      expect(parseSignedDecimalToMinor("12.345")).toBeNull();
      expect(parseSignedDecimalToMinor("abc")).toBeNull();
      expect(parseSignedDecimalToMinor("₱100.00")).toBeNull();
      expect(parseSignedDecimalToMinor("100.")).toBeNull();
      expect(parseSignedDecimalToMinor(".50")).toBeNull();
      // 9007199254741000 > Number.MAX_SAFE_INTEGER (9007199254740991)
      expect(parseSignedDecimalToMinor("90071992547410.00")).toBeNull();
    });
  });

  describe("parseBankCsv", () => {
    it("handles UTF-8 BOM, CRLF line endings, reordered headers, and quoted commas/quotes", () => {
      const csv = [
        "\uFEFFMERCHANT,DATE,AMOUNT,NOTES",
        '"Cafe, ""Main"" St",2026-03-10,-185.50,ignored',
        'Payroll Deposit,2026-03-15,"+45,000.00",ignored',
      ].join("\r\n");

      const result = parseBankCsv(csv, "acc-1");

      expect(result.errors).toEqual([]);
      expect(result.rows).toHaveLength(2);
      expect(result.rows[0]).toMatchObject({
        rowNumber: 2,
        occurredOn: "2026-03-10",
        type: "EXPENSE",
        amountMinor: 18550,
        merchantRaw: 'Cafe, "Main" St',
        merchantNormalized: 'cafe, "main" st',
      });
      expect(result.rows[1]).toMatchObject({
        rowNumber: 3,
        occurredOn: "2026-03-15",
        type: "INCOME",
        amountMinor: 4500000,
        merchantRaw: "Payroll Deposit",
      });
    });

    it("rejects empty/header-only CSVs and missing required columns", () => {
      const onlyHeader = parseBankCsv("date,amount,merchant\n   \n", "acc-1");
      expect(onlyHeader.rows).toEqual([]);
      expect(onlyHeader.errors).toEqual([
        expect.objectContaining({ row: 1, field: "file" }),
      ]);

      const missingCol = parseBankCsv(
        "date,amount\n2026-03-01,-100.00",
        "acc-1",
      );
      expect(missingCol.rows).toEqual([]);
      expect(missingCol.errors).toEqual([
        expect.objectContaining({ row: 1, field: "header" }),
      ]);
    });

    it("reports exact physical line numbers across blank lines for invalid rows", () => {
      const csv = [
        "date,amount,merchant",
        "2026-02-01,-500.00,Valid Shop",
        "",
        "2026-02-30,-100.00,Bad Date",
        "2026-02-02,abc,",
      ].join("\n");

      const result = parseBankCsv(csv, "acc-1");

      expect(result.rows).toHaveLength(1);
      expect(result.rows[0].rowNumber).toBe(2);
      expect(result.errors).toEqual([
        expect.objectContaining({ row: 4, field: "date" }),
        expect.objectContaining({ row: 5, field: "amount" }),
        expect.objectContaining({ row: 5, field: "merchant" }),
      ]);
    });

    it("assigns distinct daily_seq SHA-256 hashes for identical same-day charges, deterministically per account", () => {
      const csv = [
        "date,amount,merchant",
        '2026-05-01,-150.00,"Starbucks BGC"',
        '2026-05-01,-150.00,"  STARBUCKS   bgc "',
      ].join("\n");

      const resultA1 = parseBankCsv(csv, "acc-A");
      expect(resultA1.errors).toEqual([]);
      expect(resultA1.rows).toHaveLength(2);
      expect(resultA1.rows[0].dedupeHash).toMatch(/^[0-9a-f]{64}$/);
      expect(resultA1.rows[1].dedupeHash).toMatch(/^[0-9a-f]{64}$/);
      expect(resultA1.rows[0].dedupeHash).not.toBe(resultA1.rows[1].dedupeHash);

      const resultA2 = parseBankCsv(csv, "acc-A");
      expect(resultA2.rows.map((r) => r.dedupeHash)).toEqual(
        resultA1.rows.map((r) => r.dedupeHash),
      );

      const resultB = parseBankCsv(csv, "acc-B");
      expect(resultB.rows[0].dedupeHash).not.toBe(resultA1.rows[0].dedupeHash);
    });
  });
});
