import { apiRequest } from "./client";

export type AccountType = "CHECKING" | "SAVINGS" | "CASH" | "CREDIT";

export interface AccountDto {
  id: string;
  name: string;
  type: AccountType;
  opening_balance_minor: number;
  current_balance_minor: number;
  is_liquid: boolean;
  created_at: string;
}

export interface ListAccountsResponse {
  accounts: AccountDto[];
  liquidBalanceMinor: number;
}

export interface CreateAccountInput {
  name: string;
  type: AccountType;
  openingBalanceMinor: number;
  isLiquid?: boolean;
}

export interface UpdateAccountInput {
  name?: string;
  isLiquid?: boolean;
}

export interface AccountEnvelopeResponse {
  account: AccountDto;
}

export const accountsApi = {
  list(): Promise<ListAccountsResponse> {
    return apiRequest<ListAccountsResponse>("/accounts", {
      method: "GET",
    });
  },

  create(input: CreateAccountInput): Promise<AccountEnvelopeResponse> {
    return apiRequest<AccountEnvelopeResponse>("/accounts", {
      method: "POST",
      body: JSON.stringify(input),
    });
  },

  update(
    id: string,
    input: UpdateAccountInput,
  ): Promise<AccountEnvelopeResponse> {
    return apiRequest<AccountEnvelopeResponse>(`/accounts/${id}`, {
      method: "PATCH",
      body: JSON.stringify(input),
    });
  },
};
