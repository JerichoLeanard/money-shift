import crypto from "node:crypto";
import { ErrorDetail } from "../shared/errors";
import { normalizeMerchant } from "./autoCategorize";

export interface ParsedCsvTransaction {
  rowNumber: number;
  occurredOn: string;
  type: "INCOME" | "EXPENSE";
  amountMinor: number;
  merchantRaw: string;
  merchantNormalized: string;
  dedupeHash: string;
}

export interface CsvParseResult {
  rows: ParsedCsvTransaction[];
  errors: ErrorDetail[];
}

export function isValidIsoDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;

  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

/**
 * Parses signed decimal strings (e.g., "+15000.00", "-1200.5", "300") into
 * positive minor units + flow direction without floating-point arithmetic.
 */
export function parseSignedDecimalToMinor(
  raw: string,
): { type: "INCOME" | "EXPENSE"; amountMinor: number } | null {
  const cleaned = raw.trim().replace(/,/g, "");
  const match = /^([+-]?)(\d+)(?:\.(\d{1,2}))?$/.exec(cleaned);
  if (!match) return null;

  const sign = match[1];
  const whole = Number(match[2]);
  const fraction = Number((match[3] ?? "").padEnd(2, "0"));
  const amountMinor = whole * 100 + fraction;

  if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0) {
    return null;
  }

  return {
    type: sign === "-" ? "EXPENSE" : "INCOME",
    amountMinor,
  };
}

function splitCsvLine(line: string): string[] {
  const fields: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      fields.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  fields.push(current.trim());
  return fields;
}

/**
 * Parses bank CSV text with required headers: date, amount, merchant.
 * Computes sha256(accountId|date|type|amountMinor|merchantNormalized|dailySeq)
 * so identical legitimate same-day purchases are preserved while re-uploads deduplicate.
 */
export function parseBankCsv(
  csvText: string,
  accountId: string,
): CsvParseResult {
  const normalizedText = csvText
    .replace(/^\uFEFF/, "")
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n");
  const rawLines = normalizedText.split("\n");

  const nonEmptyLines: { lineNumber: number; text: string }[] = [];
  rawLines.forEach((line, idx) => {
    if (line.trim().length > 0) {
      nonEmptyLines.push({ lineNumber: idx + 1, text: line });
    }
  });

  if (nonEmptyLines.length < 2) {
    return {
      rows: [],
      errors: [
        {
          row: 1,
          field: "file",
          reason:
            "CSV must include a header row and at least one transaction row",
        },
      ],
    };
  }

  const headers = splitCsvLine(nonEmptyLines[0].text).map((h) =>
    h.toLowerCase(),
  );
  const dateIdx = headers.indexOf("date");
  const amountIdx = headers.indexOf("amount");
  const merchantIdx = headers.indexOf("merchant");

  if (dateIdx === -1 || amountIdx === -1 || merchantIdx === -1) {
    return {
      rows: [],
      errors: [
        {
          row: nonEmptyLines[0].lineNumber,
          field: "header",
          reason:
            "CSV header must contain 'date', 'amount', and 'merchant' columns",
        },
      ],
    };
  }

  const rows: ParsedCsvTransaction[] = [];
  const errors: ErrorDetail[] = [];
  const dailySequence = new Map<string, number>();

  for (let i = 1; i < nonEmptyLines.length; i += 1) {
    const { lineNumber, text } = nonEmptyLines[i];
    const cols = splitCsvLine(text);

    const dateRaw = (cols[dateIdx] ?? "").trim();
    const amountRaw = (cols[amountIdx] ?? "").trim();
    const merchantRaw = (cols[merchantIdx] ?? "").trim();

    let rowHasError = false;

    if (!isValidIsoDate(dateRaw)) {
      errors.push({
        row: lineNumber,
        field: "date",
        reason: `Invalid calendar date '${dateRaw}' (expected YYYY-MM-DD)`,
      });
      rowHasError = true;
    }

    const parsedAmount = parseSignedDecimalToMinor(amountRaw);
    if (!parsedAmount) {
      errors.push({
        row: lineNumber,
        field: "amount",
        reason: `Invalid non-zero decimal amount '${amountRaw}'`,
      });
      rowHasError = true;
    }

    if (merchantRaw.length === 0) {
      errors.push({
        row: lineNumber,
        field: "merchant",
        reason: "Merchant description is required",
      });
      rowHasError = true;
    }

    if (rowHasError || !parsedAmount) {
      continue;
    }

    const merchantNormalized = normalizeMerchant(merchantRaw);
    const seqKey = `${dateRaw}|${parsedAmount.type}|${parsedAmount.amountMinor}|${merchantNormalized}`;
    const dailySeq = (dailySequence.get(seqKey) ?? 0) + 1;
    dailySequence.set(seqKey, dailySeq);

    const dedupeHash = crypto
      .createHash("sha256")
      .update(`${accountId}|${seqKey}|${dailySeq}`)
      .digest("hex");

    rows.push({
      rowNumber: lineNumber,
      occurredOn: dateRaw,
      type: parsedAmount.type,
      amountMinor: parsedAmount.amountMinor,
      merchantRaw,
      merchantNormalized,
      dedupeHash,
    });
  }

  return { rows, errors };
}
