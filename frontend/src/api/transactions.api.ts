import { apiRequest } from "./client";
import type { SpendingClass } from "./categories.api";

export type TransactionType =
  | "INCOME"
  | "EXPENSE"
  | "TRANSFER_IN"
  | "TRANSFER_OUT";

export interface TransactionDto {
  id: string;
  account_id: string;
  account_name: string;
  category_id: string | null;
  category_name: string | null;
  spending_class: SpendingClass | null;
  type: TransactionType;
  amount_minor: number;
  transfer_group_id: string | null;
  merchant_raw: string;
  merchant_normalized: string;
  occurred_on: string;
  recurring_rule_id: string | null;
  occurrence_date: string | null;
  created_at: string;
}

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface ListTransactionsQuery {
  accountId?: string;
  categoryId?: string;
  type?: TransactionType;
  from?: string;
  to?: string;
  page?: number;
  limit?: number;
}

export interface ListTransactionsResponse {
  transactions: TransactionDto[];
  pagination: PaginationMeta;
}

export interface CreateTransactionInput {
  accountId: string;
  categoryId?: string | null;
  type: "INCOME" | "EXPENSE";
  amountMinor: number;
  merchantRaw: string;
  occurredOn: string;
}

export interface CreateTransactionResponse {
  transaction: TransactionDto;
  accountBalanceMinor: number;
}

export interface CreateTransferInput {
  fromAccountId: string;
  toAccountId: string;
  amountMinor: number;
  occurredOn: string;
  note?: string;
}

export interface CreateTransferResponse {
  transactions: TransactionDto[];
}

export interface CsvImportResponse {
  imported: number;
  skippedDuplicates: number;
}

function buildQueryString(query: ListTransactionsQuery): string {
  const params = new URLSearchParams();
  if (query.accountId) params.set("accountId", query.accountId);
  if (query.categoryId) params.set("categoryId", query.categoryId);
  if (query.type) params.set("type", query.type);
  if (query.from) params.set("from", query.from);
  if (query.to) params.set("to", query.to);
  if (query.page) params.set("page", String(query.page));
  if (query.limit) params.set("limit", String(query.limit));

  const qs = params.toString();
  return qs ? `?${qs}` : "";
}

export const transactionsApi = {
  list(query: ListTransactionsQuery = {}): Promise<ListTransactionsResponse> {
    return apiRequest<ListTransactionsResponse>(
      `/transactions${buildQueryString(query)}`,
      { method: "GET" }
    );
  },

  create(input: CreateTransactionInput): Promise<CreateTransactionResponse> {
    return apiRequest<CreateTransactionResponse>("/transactions", {
      method: "POST",
      body: JSON.stringify(input),
    });
  },

  transfer(input: CreateTransferInput): Promise<CreateTransferResponse> {
    return apiRequest<CreateTransferResponse>("/transactions/transfer", {
      method: "POST",
      body: JSON.stringify(input),
    });
  },

  remove(id: string): Promise<void> {
    return apiRequest<void>(`/transactions/${id}`, {
      method: "DELETE",
    });
  },

  importCsv(accountId: string, file: File): Promise<CsvImportResponse> {
    const formData = new FormData();
    formData.append("file", file);
    return apiRequest<CsvImportResponse>(`/accounts/${accountId}/import-csv`, {
      method: "POST",
      body: formData,
    });
  },
};
