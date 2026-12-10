import { apiRequest } from "./client";
import type { SpendingClass } from "./categories.api";

export type RecurrenceCadence = "WEEKLY" | "BIWEEKLY" | "MONTHLY";

export interface RecurringRuleDto {
  id: string;
  account_id: string;
  account_name: string;
  category_id: string;
  category_name: string;
  spending_class: SpendingClass | null;
  type: "INCOME" | "EXPENSE";
  amount_minor: number;
  description: string;
  cadence: RecurrenceCadence;
  anchor_day: number;
  start_date: string;
  end_date: string | null;
  is_active: boolean;
  created_at: string;
}

export interface ListRecurringRulesResponse {
  rules: RecurringRuleDto[];
}

export interface RecurringRuleEnvelopeResponse {
  rule: RecurringRuleDto;
}

export interface CreateRecurringRuleInput {
  accountId: string;
  categoryId: string;
  type: "INCOME" | "EXPENSE";
  amountMinor: number;
  description: string;
  cadence: RecurrenceCadence;
  anchorDay: number;
  startDate: string;
  endDate?: string | null;
}

export interface UpdateRecurringRuleInput {
  amountMinor?: number;
  description?: string;
  anchorDay?: number;
  endDate?: string | null;
  isActive?: boolean;
}

export interface MaterializeRecurringInput {
  upToDate?: string;
}

export interface MaterializeUpdatedAccount {
  accountId: string;
  name: string;
  currentBalanceMinor: number;
}

export interface MaterializeRecurringResponse {
  upToDate: string;
  materialized: number;
  skippedExisting: number;
  updatedAccounts: MaterializeUpdatedAccount[];
}

export const recurringApi = {
  list(): Promise<ListRecurringRulesResponse> {
    return apiRequest<ListRecurringRulesResponse>("/recurring-rules", {
      method: "GET",
    });
  },

  create(
    input: CreateRecurringRuleInput,
  ): Promise<RecurringRuleEnvelopeResponse> {
    return apiRequest<RecurringRuleEnvelopeResponse>("/recurring-rules", {
      method: "POST",
      body: JSON.stringify(input),
    });
  },

  update(
    id: string,
    input: UpdateRecurringRuleInput,
  ): Promise<RecurringRuleEnvelopeResponse> {
    return apiRequest<RecurringRuleEnvelopeResponse>(`/recurring-rules/${id}`, {
      method: "PATCH",
      body: JSON.stringify(input),
    });
  },

  remove(id: string): Promise<void> {
    return apiRequest<void>(`/recurring-rules/${id}`, {
      method: "DELETE",
    });
  },

  materialize(
    input: MaterializeRecurringInput = {},
  ): Promise<MaterializeRecurringResponse> {
    return apiRequest<MaterializeRecurringResponse>(
      "/recurring-rules/materialize",
      {
        method: "POST",
        body: JSON.stringify(input),
      },
    );
  },
};
