import { apiRequest } from "./client";

export type CategoryKind = "INCOME" | "EXPENSE";
export type SpendingClass = "ESSENTIAL" | "LUXURY";

export interface CategoryDto {
  id: string;
  name: string;
  kind: CategoryKind;
  spending_class: SpendingClass | null;
  created_at: string;
}

export interface CategorizationRuleDto {
  id: string;
  match_keyword: string;
  category_id: string;
  category_name: string;
  priority: number;
  created_at: string;
}

export interface ListCategoriesResponse {
  categories: CategoryDto[];
}

export interface CreateCategoryInput {
  name: string;
  kind: CategoryKind;
  spendingClass?: SpendingClass | null;
}

export interface CategoryEnvelopeResponse {
  category: CategoryDto;
}

export interface ListRulesResponse {
  rules: CategorizationRuleDto[];
}

export interface CreateRuleInput {
  matchKeyword: string;
  categoryId: string;
  priority?: number;
}

export interface RuleEnvelopeResponse {
  rule: CategorizationRuleDto;
}

export const categoriesApi = {
  listCategories(): Promise<ListCategoriesResponse> {
    return apiRequest<ListCategoriesResponse>("/categories", {
      method: "GET",
    });
  },

  createCategory(
    input: CreateCategoryInput,
  ): Promise<CategoryEnvelopeResponse> {
    return apiRequest<CategoryEnvelopeResponse>("/categories", {
      method: "POST",
      body: JSON.stringify(input),
    });
  },

  deleteCategory(id: string): Promise<void> {
    return apiRequest<void>(`/categories/${id}`, {
      method: "DELETE",
    });
  },

  listRules(): Promise<ListRulesResponse> {
    return apiRequest<ListRulesResponse>("/categorization-rules", {
      method: "GET",
    });
  },

  createRule(input: CreateRuleInput): Promise<RuleEnvelopeResponse> {
    return apiRequest<RuleEnvelopeResponse>("/categorization-rules", {
      method: "POST",
      body: JSON.stringify(input),
    });
  },

  deleteRule(id: string): Promise<void> {
    return apiRequest<void>(`/categorization-rules/${id}`, {
      method: "DELETE",
    });
  },
};
