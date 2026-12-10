/**
 * Exact monetary utilities for Money Shift (NFR-01).
 * All monetary values are represented as integer minor units (e.g. PHP centavos).
 * Floating-point arithmetic is strictly prohibited.
 */

export type MinorUnitsInput = number | bigint | string;

export interface ParseMoneyOptions {
  allowNegative?: boolean;
  allowZero?: boolean;
}

export type ParseMoneyResult =
  | { ok: true; minor: number; minorString: string }
  | { ok: false; error: string };

const MAX_SAFE_BIGINT = BigInt(Number.MAX_SAFE_INTEGER);
const MIN_SAFE_BIGINT = BigInt(Number.MIN_SAFE_INTEGER);

/**
 * Converts a validated integer minor-unit input (number, bigint, or integer string)
 * into a native BigInt. Throws if given a non-integer or unsafe float.
 */
export function toBigIntMinor(value: MinorUnitsInput): bigint {
  if (typeof value === "bigint") {
    return value;
  }

  if (typeof value === "number") {
    if (!Number.isSafeInteger(value)) {
      throw new RangeError(
        `Unsafe or non-integer minor-unit number: ${String(value)}`,
      );
    }
    return BigInt(value);
  }

  const trimmed = value.trim();
  if (!/^-?\d+$/.test(trimmed)) {
    throw new FormatError(`Invalid integer minor-unit string: "${value}"`);
  }
  return BigInt(trimmed);
}

class FormatError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "FormatError";
  }
}

/**
 * Resolves the display symbol for an ISO-4217 currency code (defaults to PHP -> ₱).
 */
export function getCurrencySymbol(currencyCode = "PHP"): string {
  const normalized = currencyCode.trim().toUpperCase() || "PHP";
  if (normalized === "PHP") {
    return "₱";
  }

  try {
    const parts = new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: normalized,
      currencyDisplay: "narrowSymbol",
    }).formatToParts(0);

    const symbolPart = parts.find((part) => part.type === "currency");
    return symbolPart ? symbolPart.value : `${normalized} `;
  } catch {
    return `${normalized} `;
  }
}

/**
 * Formats integer minor units into a localized currency string using pure BigInt math.
 * Example: 4190000 ("PHP") -> "₱41,900.00", -750000 ("PHP") -> "-₱7,500.00"
 */
export function formatMinorToCurrency(
  minorUnits: MinorUnitsInput,
  currencyCode = "PHP",
  options?: { showPlusSign?: boolean },
): string {
  const minor = toBigIntMinor(minorUnits);
  const isNegative = minor < 0n;
  const absMinor = isNegative ? -minor : minor;

  const whole = absMinor / 100n;
  const fraction = (absMinor % 100n).toString().padStart(2, "0");

  const groupedWhole = new Intl.NumberFormat("en-US", {
    useGrouping: true,
    maximumFractionDigits: 0,
  }).format(whole);

  const symbol = getCurrencySymbol(currencyCode);
  const sign = isNegative
    ? "-"
    : options?.showPlusSign && minor > 0n
      ? "+"
      : "";

  return `${sign}${symbol}${groupedWhole}.${fraction}`;
}

/**
 * Parse a user-entered major-unit monetary string (e.g., "1,250.50", "19.99", "-50")
 * into exact integer minor units without using parseFloat or floating-point math.
 */
export function parseMajorToMinor(
  rawInput: string,
  options: ParseMoneyOptions = {},
): ParseMoneyResult {
  const cleaned = rawInput.trim().replace(/,/g, "");
  if (!cleaned) {
    return { ok: false, error: "Amount is required." };
  }

  if (/^[+-]?\d+\.$/.test(cleaned)) {
    return {
      ok: false,
      error: "Enter cents/centavos after the decimal point.",
    };
  }

  const match = cleaned.match(/^([+-])?(\d+)(?:\.(\d+))?$/);
  if (!match) {
    return { ok: false, error: "Enter a valid amount (e.g., 1250.00)." };
  }

  const sign = match[1] ?? "+";
  const wholeStr = match[2];
  const fracStr = match[3] ?? "";

  if (fracStr.length > 2) {
    return { ok: false, error: "Enter at most 2 decimal places." };
  }

  if (sign === "-" && !options.allowNegative) {
    return { ok: false, error: "Amount cannot be negative." };
  }

  const paddedFrac = fracStr.padEnd(2, "0");
  const absMinor = BigInt(wholeStr) * 100n + BigInt(paddedFrac);

  if (absMinor === 0n && !options.allowZero) {
    return { ok: false, error: "Amount must be greater than zero." };
  }

  const signedMinor = sign === "-" && absMinor > 0n ? -absMinor : absMinor;
  if (signedMinor > MAX_SAFE_BIGINT || signedMinor < MIN_SAFE_BIGINT) {
    return { ok: false, error: "Amount exceeds maximum supported limit." };
  }

  return {
    ok: true,
    minor: Number(signedMinor),
    minorString: signedMinor.toString(),
  };
}

/**
 * Convenience wrapper returning a safe integer or null when invalid.
 */
export function parseMajorToSafeInteger(
  rawInput: string,
  options: ParseMoneyOptions = {},
): number | null {
  const result = parseMajorToMinor(rawInput, options);
  return result.ok ? result.minor : null;
}

/**
 * Exact BigInt addition for combining multiple minor-unit values without drift.
 */
export function addMinorUnits(a: MinorUnitsInput, b: MinorUnitsInput): bigint {
  return toBigIntMinor(a) + toBigIntMinor(b);
}

/**
 * Exact BigInt subtraction for computing differences between minor-unit values.
 */
export function subtractMinorUnits(
  a: MinorUnitsInput,
  b: MinorUnitsInput,
): bigint {
  return toBigIntMinor(a) - toBigIntMinor(b);
}

export { MAX_SAFE_BIGINT, MIN_SAFE_BIGINT };
