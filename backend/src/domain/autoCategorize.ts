export interface KeywordRule {
  id: string;
  matchKeyword: string;
  categoryId: string;
  priority: number;
}

export function normalizeMerchant(raw: string): string {
  return raw.trim().toLowerCase().replace(/\s+/g, " ");
}

/**
 * Pure domain matcher (FR-10): evaluates rules in ascending priority order
 * (lower priority number wins) using case-insensitive substring matching.
 */
export function matchCategoryByKeyword(
  merchantRaw: string,
  rules: readonly KeywordRule[],
): string | null {
  const normalizedMerchant = normalizeMerchant(merchantRaw);
  if (!normalizedMerchant || rules.length === 0) {
    return null;
  }

  const ordered = [...rules].sort((a, b) => a.priority - b.priority);

  for (const rule of ordered) {
    const keyword = rule.matchKeyword.trim().toLowerCase();
    if (keyword.length > 0 && normalizedMerchant.includes(keyword)) {
      return rule.categoryId;
    }
  }

  return null;
}
