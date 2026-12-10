import { describe, expect, it } from "vitest";
import {
  KeywordRule,
  matchCategoryByKeyword,
  normalizeMerchant,
} from "../../src/domain/autoCategorize";

describe("autoCategorize domain engine", () => {
  describe("normalizeMerchant", () => {
    it("trims edges, lowercases, and collapses repeated internal whitespace", () => {
      expect(normalizeMerchant("  MERALCO   Main \t Branch\n ")).toBe(
        "meralco main branch",
      );
      expect(normalizeMerchant("   ")).toBe("");
    });
  });

  describe("matchCategoryByKeyword", () => {
    it("matches case-insensitively and picks the lowest priority number without mutating input", () => {
      const rules: KeywordRule[] = [
        {
          id: "r-broad",
          matchKeyword: "grab",
          categoryId: "cat-transport",
          priority: 20,
        },
        {
          id: "r-specific",
          matchKeyword: "GRABFOOD",
          categoryId: "cat-dining",
          priority: 5,
        },
      ];

      const matched = matchCategoryByKeyword("  GrabFood  Manila ", rules);

      expect(matched).toBe("cat-dining");
      // Input rule array order must remain intact
      expect(rules.map((r) => r.id)).toEqual(["r-broad", "r-specific"]);
    });

    it("ignores blank/whitespace keywords instead of matching every merchant", () => {
      const rules: KeywordRule[] = [
        {
          id: "r-blank",
          matchKeyword: "   ",
          categoryId: "cat-broken",
          priority: 1,
        },
        {
          id: "r-valid",
          matchKeyword: "puregold",
          categoryId: "cat-groceries",
          priority: 10,
        },
      ];

      expect(matchCategoryByKeyword("Puregold Makati", rules)).toBe(
        "cat-groceries",
      );
      expect(matchCategoryByKeyword("Unrelated Store", rules)).toBeNull();
    });

    it("returns null for blank merchants, empty rules, or unmatched descriptions", () => {
      const rules: KeywordRule[] = [
        {
          id: "r1",
          matchKeyword: "meralco",
          categoryId: "cat-utilities",
          priority: 1,
        },
      ];

      expect(matchCategoryByKeyword("   ", rules)).toBeNull();
      expect(matchCategoryByKeyword("MERALCO", [])).toBeNull();
      expect(matchCategoryByKeyword("Netflix Subscription", rules)).toBeNull();
    });
  });
});
