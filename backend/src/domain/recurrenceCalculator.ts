export type RecurrenceCadence = "WEEKLY" | "BIWEEKLY" | "MONTHLY";

export interface RecurrenceRuleSpec {
  cadence: RecurrenceCadence;
  anchorDay: number;
  startDate: string; // YYYY-MM-DD
  endDate: string | null; // YYYY-MM-DD | null
  isActive: boolean;
}

const MS_PER_DAY = 86_400_000;

function parseIsoDate(iso: string): {
  year: number;
  month: number;
  day: number;
} {
  const [y, m, d] = iso.split("-").map(Number);
  return { year: y, month: m, day: d };
}

export function formatIsoDate(
  year: number,
  month: number,
  day: number,
): string {
  const y = String(year).padStart(4, "0");
  const m = String(month).padStart(2, "0");
  const d = String(day).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function toUtcMs(iso: string): number {
  const { year, month, day } = parseIsoDate(iso);
  return Date.UTC(year, month - 1, day);
}

function addDaysIso(iso: string, days: number): string {
  const dt = new Date(toUtcMs(iso) + days * MS_PER_DAY);
  return formatIsoDate(
    dt.getUTCFullYear(),
    dt.getUTCMonth() + 1,
    dt.getUTCDate(),
  );
}

// Implement daysInMonth and clampMonthlyDate.
export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function clampMonthlyDate(
  year: number,
  month: number,
  anchorDay: number,
): string {
  const day = Math.min(anchorDay, daysInMonth(year, month));
  return formatIsoDate(year, month, day);
}

/**
 * Generates all scheduled YYYY-MM-DD occurrence dates for an active rule
 * falling within [rangeStart, rangeEnd] (inclusive), respecting startDate,
 * optional endDate, and Edge Case A month-end clamping.
 */
export function generateOccurrencesInRange(
  rule: RecurrenceRuleSpec,
  rangeStart: string,
  rangeEnd: string,
): string[] {
  if (!rule.isActive) {
    return [];
  }

  const effectiveEnd =
    rule.endDate && rule.endDate < rangeEnd ? rule.endDate : rangeEnd;
  if (effectiveEnd < rule.startDate || effectiveEnd < rangeStart) {
    return [];
  }

  const occurrences: string[] = [];

  if (rule.cadence === "MONTHLY") {
    const startParts = parseIsoDate(
      rule.startDate > rangeStart ? rule.startDate : rangeStart,
    );
    let year = startParts.year;
    let month = startParts.month;

    while (formatIsoDate(year, month, 1) <= effectiveEnd) {
      const candidate = clampMonthlyDate(year, month, rule.anchorDay);
      if (
        candidate >= rule.startDate &&
        candidate >= rangeStart &&
        candidate <= effectiveEnd
      ) {
        occurrences.push(candidate);
      }

      if (month === 12) {
        year += 1;
        month = 1;
      } else {
        month += 1;
      }
    }

    return occurrences;
  }

  // WEEKLY (7 days) or BIWEEKLY (14 days), anchored strictly to rule.startDate
  const stepDays = rule.cadence === "WEEKLY" ? 7 : 14;
  let cursor = rule.startDate;

  if (cursor < rangeStart) {
    const diffDays = Math.floor(
      (toUtcMs(rangeStart) - toUtcMs(cursor)) / MS_PER_DAY,
    );
    const steps = Math.floor(diffDays / stepDays);
    cursor = addDaysIso(cursor, steps * stepDays);
    if (cursor < rangeStart) {
      cursor = addDaysIso(cursor, stepDays);
    }
  }

  while (cursor <= effectiveEnd) {
    occurrences.push(cursor);
    cursor = addDaysIso(cursor, stepDays);
  }

  return occurrences;
}
