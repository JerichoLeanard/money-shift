import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";
import { accountsApi, type AccountDto } from "../api/accounts.api";
import { categoriesApi, type CategoryDto } from "../api/categories.api";
import { ApiClientError, type ApiFieldError } from "../api/client";
import {
  transactionsApi,
  type CsvImportResponse,
  type PaginationMeta,
  type TransactionDto,
  type TransactionType,
} from "../api/transactions.api";
import { CategoriesRulesPanel } from "../components/CategoriesRulesPanel";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { useAuth } from "../context/AuthContext";
import { formatMinorToCurrency, parseMajorToMinor } from "../utils/money";

type ActiveTab = "ledger" | "record" | "transfer" | "import" | "categories";

const MAX_CSV_BYTES = 2 * 1024 * 1024; // 2 MB backend limit

function getTodayIsoDate(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function isInflowType(type: TransactionType): boolean {
  return type === "INCOME" || type === "TRANSFER_IN";
}

function formatTransactionType(type: TransactionType): string {
  switch (type) {
    case "INCOME":
      return "Income";
    case "EXPENSE":
      return "Expense";
    case "TRANSFER_IN":
      return "Transfer In";
    case "TRANSFER_OUT":
      return "Transfer Out";
  }
}

export function TransactionsPage() {
  const { user } = useAuth();
  const currencyCode = user?.currency_code ?? "PHP";

  const [activeTab, setActiveTab] = useState<ActiveTab>("ledger");

  // Reference data for filters & forms
  const [accounts, setAccounts] = useState<AccountDto[]>([]);
  const [categories, setCategories] = useState<CategoryDto[]>([]);
  const [refError, setRefError] = useState<string | null>(null);

  // Ledger state
  const [transactions, setTransactions] = useState<TransactionDto[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta>({
    page: 1,
    limit: 15,
    total: 0,
    totalPages: 1,
  });
  const [isLoadingLedger, setIsLoadingLedger] = useState(true);
  const [ledgerError, setLedgerError] = useState<string | null>(null);

  // Filters
  const [filterAccountId, setFilterAccountId] = useState("");
  const [filterCategoryId, setFilterCategoryId] = useState("");
  const [filterType, setFilterType] = useState<"" | TransactionType>("");
  const [filterFrom, setFilterFrom] = useState("");
  const [filterTo, setFilterTo] = useState("");
  const [page, setPage] = useState(1);

  // Delete transaction dialog
  const [pendingDeleteTx, setPendingDeleteTx] = useState<TransactionDto | null>(
    null,
  );
  const [isDeletingTx, setIsDeletingTx] = useState(false);
  const [deleteTxError, setDeleteTxError] = useState<string | null>(null);

  // Record entry form
  const [entryType, setEntryType] = useState<"INCOME" | "EXPENSE">("EXPENSE");
  const [entryAccountId, setEntryAccountId] = useState("");
  const [entryCategoryId, setEntryCategoryId] = useState("");
  const [entryAmountInput, setEntryAmountInput] = useState("");
  const [entryMerchant, setEntryMerchant] = useState("");
  const [entryDate, setEntryDate] = useState(getTodayIsoDate);
  const [entryFieldErrors, setEntryFieldErrors] = useState<
    Record<string, string>
  >({});
  const [entryError, setEntryError] = useState<string | null>(null);
  const [entrySuccess, setEntrySuccess] = useState<string | null>(null);
  const [isRecording, setIsRecording] = useState(false);

  // Transfer form
  const [fromAccountId, setFromAccountId] = useState("");
  const [toAccountId, setToAccountId] = useState("");
  const [transferAmountInput, setTransferAmountInput] = useState("");
  const [transferDate, setTransferDate] = useState(getTodayIsoDate);
  const [transferNote, setTransferNote] = useState("");
  const [transferFieldErrors, setTransferFieldErrors] = useState<
    Record<string, string>
  >({});
  const [transferError, setTransferError] = useState<string | null>(null);
  const [transferSuccess, setTransferSuccess] = useState<string | null>(null);
  const [isTransferring, setIsTransferring] = useState(false);

  // CSV Import form
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [csvAccountId, setCsvAccountId] = useState("");
  const [csvFile, setCsvFile] = useState<File | null>(null);
  const [csvClientError, setCsvClientError] = useState<string | null>(null);
  const [csvServerError, setCsvServerError] = useState<string | null>(null);
  const [csvRowErrors, setCsvRowErrors] = useState<ApiFieldError[]>([]);
  const [csvResult, setCsvResult] = useState<CsvImportResponse | null>(null);
  const [isImportingCsv, setIsImportingCsv] = useState(false);

  const loadReferenceData = useCallback(async () => {
    setRefError(null);
    try {
      const [accRes, catRes] = await Promise.all([
        accountsApi.list(),
        categoriesApi.listCategories(),
      ]);
      setAccounts(accRes.accounts);
      setCategories(catRes.categories);

      const firstId = accRes.accounts[0]?.id ?? "";
      const secondId = accRes.accounts[1]?.id ?? firstId;

      setEntryAccountId((prev) =>
        prev && accRes.accounts.some((a) => a.id === prev) ? prev : firstId,
      );
      setCsvAccountId((prev) =>
        prev && accRes.accounts.some((a) => a.id === prev) ? prev : firstId,
      );
      setFromAccountId((prev) =>
        prev && accRes.accounts.some((a) => a.id === prev) ? prev : firstId,
      );
      setToAccountId((prev) =>
        prev && accRes.accounts.some((a) => a.id === prev) ? prev : secondId,
      );
    } catch (err: unknown) {
      if (err instanceof ApiClientError) {
        setRefError(err.message);
      } else {
        setRefError("Unable to load accounts and categories.");
      }
    }
  }, []);

  const loadTransactions = useCallback(async () => {
    setIsLoadingLedger(true);
    setLedgerError(null);
    try {
      const data = await transactionsApi.list({
        accountId: filterAccountId || undefined,
        categoryId: filterCategoryId || undefined,
        type: filterType || undefined,
        from: filterFrom || undefined,
        to: filterTo || undefined,
        page,
        limit: 15,
      });
      setTransactions(data.transactions);
      setPagination(data.pagination);
    } catch (err: unknown) {
      if (err instanceof ApiClientError) {
        setLedgerError(err.message);
      } else {
        setLedgerError("Unable to load ledger transactions.");
      }
    } finally {
      setIsLoadingLedger(false);
    }
  }, [
    filterAccountId,
    filterCategoryId,
    filterType,
    filterFrom,
    filterTo,
    page,
  ]);

  useEffect(() => {
    void loadReferenceData();
  }, [loadReferenceData]);

  useEffect(() => {
    void loadTransactions();
  }, [loadTransactions]);

  function handleTabChange(nextTab: ActiveTab) {
    setActiveTab(nextTab);
    if (nextTab !== "categories") {
      void loadReferenceData();
    }
  }

  const compatibleCategories = useMemo(
    () => categories.filter((c) => c.kind === entryType),
    [categories, entryType],
  );

  const hasActiveFilters = Boolean(
    filterAccountId || filterCategoryId || filterType || filterFrom || filterTo,
  );

  function clearFilters() {
    setFilterAccountId("");
    setFilterCategoryId("");
    setFilterType("");
    setFilterFrom("");
    setFilterTo("");
    setPage(1);
  }

  async function handleRecordSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setEntryError(null);
    setEntrySuccess(null);

    const nextErrors: Record<string, string> = {};
    if (!entryAccountId) {
      nextErrors.accountId = "Select an account.";
    }
    const trimmedMerchant = entryMerchant.trim();
    if (!trimmedMerchant) {
      nextErrors.merchantRaw = "Merchant or description is required.";
    }
    if (!entryDate) {
      nextErrors.occurredOn = "Date is required.";
    }

    const parsed = parseMajorToMinor(entryAmountInput, {
      allowNegative: false,
      allowZero: false,
    });
    if (!parsed.ok) {
      nextErrors.amount = parsed.error;
    }

    if (Object.keys(nextErrors).length > 0 || !parsed.ok) {
      setEntryFieldErrors(nextErrors);
      return;
    }

    setEntryFieldErrors({});
    setIsRecording(true);

    try {
      const res = await transactionsApi.create({
        accountId: entryAccountId,
        categoryId: entryCategoryId || null,
        type: entryType,
        amountMinor: parsed.minor,
        merchantRaw: trimmedMerchant,
        occurredOn: entryDate,
      });

      const assignedLabel = res.transaction.category_name
        ? ` under ${res.transaction.category_name}`
        : " (uncategorized)";

      setEntryAmountInput("");
      setEntryMerchant("");
      setEntryCategoryId("");
      setEntrySuccess(
        `Recorded ${formatMinorToCurrency(res.transaction.amount_minor, currencyCode)} for "${res.transaction.merchant_raw}"${assignedLabel}.`,
      );
      setPage(1);
      await Promise.all([loadTransactions(), loadReferenceData()]);
    } catch (err: unknown) {
      if (err instanceof ApiClientError) {
        const mapped: Record<string, string> = {};
        for (const item of err.details) {
          if (item.field) mapped[item.field] = item.reason;
        }
        setEntryFieldErrors(mapped);
        setEntryError(err.message);
      } else {
        setEntryError("Unable to record transaction right now.");
      }
    } finally {
      setIsRecording(false);
    }
  }

  async function handleTransferSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setTransferError(null);
    setTransferSuccess(null);

    const nextErrors: Record<string, string> = {};
    if (!fromAccountId) {
      nextErrors.fromAccountId = "Select a source account.";
    }
    if (!toAccountId) {
      nextErrors.toAccountId = "Select a destination account.";
    }
    if (fromAccountId && toAccountId && fromAccountId === toAccountId) {
      nextErrors.toAccountId =
        "Source and destination accounts must be different.";
    }
    if (!transferDate) {
      nextErrors.occurredOn = "Transfer date is required.";
    }

    const parsed = parseMajorToMinor(transferAmountInput, {
      allowNegative: false,
      allowZero: false,
    });
    if (!parsed.ok) {
      nextErrors.amount = parsed.error;
    }

    if (Object.keys(nextErrors).length > 0 || !parsed.ok) {
      setTransferFieldErrors(nextErrors);
      return;
    }

    setTransferFieldErrors({});
    setIsTransferring(true);

    try {
      await transactionsApi.transfer({
        fromAccountId,
        toAccountId,
        amountMinor: parsed.minor,
        occurredOn: transferDate,
        note: transferNote.trim() || undefined,
      });
      setTransferAmountInput("");
      setTransferNote("");
      setTransferSuccess(
        `Transferred ${formatMinorToCurrency(parsed.minor, currencyCode)} between accounts.`,
      );
      setPage(1);
      await Promise.all([loadTransactions(), loadReferenceData()]);
    } catch (err: unknown) {
      if (err instanceof ApiClientError) {
        const mapped: Record<string, string> = {};
        for (const item of err.details) {
          if (item.field) mapped[item.field] = item.reason;
        }
        setTransferFieldErrors(mapped);
        setTransferError(err.message);
      } else {
        setTransferError("Unable to record transfer right now.");
      }
    } finally {
      setIsTransferring(false);
    }
  }

  function handleCsvFileChange(event: ChangeEvent<HTMLInputElement>) {
    setCsvClientError(null);
    setCsvServerError(null);
    setCsvRowErrors([]);
    setCsvResult(null);

    const selected = event.target.files?.[0] ?? null;
    if (!selected) {
      setCsvFile(null);
      return;
    }

    const lowerName = selected.name.toLowerCase();
    if (!lowerName.endsWith(".csv") && selected.type !== "text/csv") {
      setCsvFile(null);
      setCsvClientError("Select a valid .csv file.");
      return;
    }

    if (selected.size > MAX_CSV_BYTES) {
      setCsvFile(null);
      setCsvClientError("CSV file exceeds the 2 MB maximum upload size.");
      return;
    }

    setCsvFile(selected);
  }

  async function handleCsvSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCsvClientError(null);
    setCsvServerError(null);
    setCsvRowErrors([]);
    setCsvResult(null);

    if (!csvAccountId) {
      setCsvClientError("Select a destination account before importing.");
      return;
    }
    if (!csvFile) {
      setCsvClientError("Choose a .csv file to upload.");
      return;
    }

    setIsImportingCsv(true);

    try {
      const result = await transactionsApi.importCsv(csvAccountId, csvFile);
      setCsvResult(result);
      setCsvFile(null);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
      setPage(1);
      await Promise.all([loadTransactions(), loadReferenceData()]);
    } catch (err: unknown) {
      if (err instanceof ApiClientError) {
        setCsvServerError(err.message);
        setCsvRowErrors(err.details);
      } else {
        setCsvServerError("Unable to import CSV file right now.");
      }
    } finally {
      setIsImportingCsv(false);
    }
  }

  async function handleConfirmDeleteTx() {
    if (!pendingDeleteTx) return;
    setIsDeletingTx(true);
    setDeleteTxError(null);

    try {
      await transactionsApi.remove(pendingDeleteTx.id);
      setPendingDeleteTx(null);
      await Promise.all([loadTransactions(), loadReferenceData()]);
    } catch (err: unknown) {
      setPendingDeleteTx(null);
      if (err instanceof ApiClientError) {
        setDeleteTxError(err.message);
      } else {
        setDeleteTxError("Unable to delete transaction.");
      }
    } finally {
      setIsDeletingTx(false);
    }
  }

  return (
    <div>
      <header className="page-header">
        <div>
          <h1>Transactions</h1>
          <p className="page-subtitle">
            Inspect ledger history, record income and expenses, transfer funds,
            or import bank CSV statements.
          </p>
        </div>
      </header>

      {refError && (
        <div
          className="banner banner-error"
          role="alert"
          style={{ marginBottom: "var(--space-4)" }}
        >
          {refError}
        </div>
      )}

      {/* Workspace Sub-Navigation */}
      <div
        className="subnav-tabs"
        role="tablist"
        aria-label="Transaction tools"
      >
        <button
          type="button"
          role="tab"
          className="subnav-tab"
          aria-selected={activeTab === "ledger"}
          onClick={() => handleTabChange("ledger")}
        >
          Ledger ({pagination.total})
        </button>
        <button
          type="button"
          role="tab"
          className="subnav-tab"
          aria-selected={activeTab === "record"}
          onClick={() => handleTabChange("record")}
        >
          Record Entry
        </button>
        <button
          type="button"
          role="tab"
          className="subnav-tab"
          aria-selected={activeTab === "transfer"}
          onClick={() => handleTabChange("transfer")}
        >
          Transfer
        </button>
        <button
          type="button"
          role="tab"
          className="subnav-tab"
          aria-selected={activeTab === "import"}
          onClick={() => handleTabChange("import")}
        >
          Import CSV
        </button>
        <button
          type="button"
          role="tab"
          className="subnav-tab"
          aria-selected={activeTab === "categories"}
          onClick={() => handleTabChange("categories")}
        >
          Categories &amp; Rules
        </button>
      </div>

      {/* TAB 1: LEDGER */}
      {activeTab === "ledger" && (
        <div className="section-stack">
          <section className="surface" aria-labelledby="ledger-filters-heading">
            <div className="section-header-row">
              <h2 id="ledger-filters-heading">Filter Ledger</h2>
              {hasActiveFilters && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={clearFilters}
                >
                  Clear filters
                </button>
              )}
            </div>

            <div className="form-grid">
              <div className="field">
                <label htmlFor="filter-account" className="field-label">
                  Account
                </label>
                <select
                  id="filter-account"
                  className="field-select"
                  value={filterAccountId}
                  onChange={(e) => {
                    setFilterAccountId(e.target.value);
                    setPage(1);
                  }}
                >
                  <option value="">All accounts</option>
                  {accounts.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="field">
                <label htmlFor="filter-type" className="field-label">
                  Type
                </label>
                <select
                  id="filter-type"
                  className="field-select"
                  value={filterType}
                  onChange={(e) => {
                    setFilterType(e.target.value as "" | TransactionType);
                    setPage(1);
                  }}
                >
                  <option value="">All types</option>
                  <option value="INCOME">Income</option>
                  <option value="EXPENSE">Expense</option>
                  <option value="TRANSFER_IN">Transfer In</option>
                  <option value="TRANSFER_OUT">Transfer Out</option>
                </select>
              </div>

              <div className="field">
                <label htmlFor="filter-category" className="field-label">
                  Category
                </label>
                <select
                  id="filter-category"
                  className="field-select"
                  value={filterCategoryId}
                  onChange={(e) => {
                    setFilterCategoryId(e.target.value);
                    setPage(1);
                  }}
                >
                  <option value="">All categories</option>
                  {categories.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="field">
                <label htmlFor="filter-from" className="field-label">
                  From date
                </label>
                <input
                  id="filter-from"
                  type="date"
                  className="field-input tabular-nums"
                  value={filterFrom}
                  onChange={(e) => {
                    setFilterFrom(e.target.value);
                    setPage(1);
                  }}
                />
              </div>

              <div className="field">
                <label htmlFor="filter-to" className="field-label">
                  To date
                </label>
                <input
                  id="filter-to"
                  type="date"
                  className="field-input tabular-nums"
                  value={filterTo}
                  onChange={(e) => {
                    setFilterTo(e.target.value);
                    setPage(1);
                  }}
                />
              </div>
            </div>
          </section>

          <section className="surface" aria-labelledby="ledger-entries-heading">
            <div className="section-header-row">
              <h2 id="ledger-entries-heading">Ledger Entries</h2>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => handleTabChange("record")}
              >
                New entry
              </button>
            </div>

            {deleteTxError && (
              <div
                className="banner banner-error"
                role="alert"
                style={{ marginBottom: "var(--space-4)" }}
              >
                {deleteTxError}
              </div>
            )}

            {isLoadingLedger && (
              <p className="text-secondary" role="status" aria-live="polite">
                Loading transactions…
              </p>
            )}

            {!isLoadingLedger && ledgerError && (
              <div className="banner banner-error" role="alert">
                <p>{ledgerError}</p>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  style={{ marginTop: "var(--space-3)" }}
                  onClick={() => void loadTransactions()}
                >
                  Retry
                </button>
              </div>
            )}

            {!isLoadingLedger && !ledgerError && transactions.length === 0 && (
              <div className="empty-state">
                <div className="empty-state-title">
                  {hasActiveFilters
                    ? "No transactions match your active filters"
                    : "No transactions recorded yet"}
                </div>
                <p className="empty-state-body">
                  {hasActiveFilters
                    ? "Adjust or clear your date, account, or category filters to view entries."
                    : "Record an income or expense entry, transfer funds between accounts, or import a bank CSV file."}
                </p>
              </div>
            )}

            {!isLoadingLedger && !ledgerError && transactions.length > 0 && (
              <>
                <div className="table-scroll">
                  <table className="ledger-table responsive-table">
                    <thead>
                      <tr>
                        <th scope="col">Date</th>
                        <th scope="col">Merchant &amp; Account</th>
                        <th scope="col">Category &amp; Type</th>
                        <th scope="col" className="col-num">
                          Amount ({currencyCode})
                        </th>
                        <th scope="col" className="col-num">
                          Actions
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {transactions.map((tx) => {
                        const inflow = isInflowType(tx.type);
                        const signedMinor = inflow
                          ? tx.amount_minor
                          : -tx.amount_minor;

                        return (
                          <tr key={tx.id}>
                            <td
                              data-label="Date"
                              className="tabular-nums text-secondary"
                            >
                              {tx.occurred_on}
                            </td>
                            <td data-label="Merchant & Account">
                              <div className="cell-primary">
                                {tx.merchant_raw}
                              </div>
                              <div className="cell-sub">
                                {tx.account_name}
                                {tx.recurring_rule_id ? " · Recurring" : ""}
                              </div>
                            </td>
                            <td data-label="Category & Type">
                              <div
                                className="cell-meta-row"
                                style={{ marginTop: 0 }}
                              >
                                <span
                                  className={
                                    tx.type === "INCOME"
                                      ? "badge badge-income"
                                      : tx.type === "EXPENSE"
                                        ? "badge badge-expense"
                                        : "badge badge-transfer"
                                  }
                                >
                                  {formatTransactionType(tx.type)}
                                </span>
                                {tx.category_name ? (
                                  <span>{tx.category_name}</span>
                                ) : (
                                  <span className="text-muted">
                                    Uncategorized
                                  </span>
                                )}
                                {tx.spending_class === "ESSENTIAL" && (
                                  <span className="badge badge-essential">
                                    Essential
                                  </span>
                                )}
                                {tx.spending_class === "LUXURY" && (
                                  <span className="badge badge-luxury">
                                    Luxury
                                  </span>
                                )}
                              </div>
                            </td>
                            <td
                              data-label={`Amount (${currencyCode})`}
                              className={
                                inflow
                                  ? "col-num money-positive"
                                  : "col-num money-negative"
                              }
                            >
                              <strong>
                                {formatMinorToCurrency(
                                  signedMinor,
                                  currencyCode,
                                  { showPlusSign: true },
                                )}
                              </strong>
                            </td>
                            <td data-label="Actions" className="col-num">
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                onClick={() => {
                                  setDeleteTxError(null);
                                  setPendingDeleteTx(tx);
                                }}
                              >
                                Delete
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                <div className="pagination-bar">
                  <span className="text-secondary tabular-nums">
                    Page {pagination.page} of{" "}
                    {Math.max(1, pagination.totalPages)} ({pagination.total}{" "}
                    total entries)
                  </span>
                  <div className="inline-actions">
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={pagination.page <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                    >
                      Previous
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={pagination.page >= pagination.totalPages}
                      onClick={() => setPage((p) => p + 1)}
                    >
                      Next
                    </button>
                  </div>
                </div>
              </>
            )}
          </section>
        </div>
      )}

      {/* TAB 2: RECORD ENTRY */}
      {activeTab === "record" && (
        <section className="surface" aria-labelledby="record-entry-heading">
          <h2 id="record-entry-heading">Record Income or Expense</h2>
          <p
            className="page-subtitle"
            style={{ marginBottom: "var(--space-4)" }}
          >
            Leave Category on automatic matching to apply your keyword
            categorization rules.
          </p>

          {entrySuccess && (
            <div
              className="banner banner-success"
              role="status"
              style={{ marginBottom: "var(--space-4)" }}
            >
              {entrySuccess}
            </div>
          )}

          {entryError && (
            <div
              className="banner banner-error"
              role="alert"
              style={{ marginBottom: "var(--space-4)" }}
            >
              {entryError}
            </div>
          )}

          {accounts.length === 0 ? (
            <div className="empty-state">
              <div className="empty-state-title">No accounts available</div>
              <p className="empty-state-body">
                Create an account in the Accounts section before recording
                transactions.
              </p>
            </div>
          ) : (
            <form onSubmit={handleRecordSubmit} noValidate>
              <div className="form-grid">
                <div className="field">
                  <label htmlFor="entry-type" className="field-label">
                    Transaction type
                  </label>
                  <select
                    id="entry-type"
                    className="field-select"
                    value={entryType}
                    onChange={(e) => {
                      setEntryType(e.target.value as "INCOME" | "EXPENSE");
                      setEntryCategoryId("");
                    }}
                    disabled={isRecording}
                  >
                    <option value="EXPENSE">Expense</option>
                    <option value="INCOME">Income</option>
                  </select>
                </div>

                <div className="field">
                  <label htmlFor="entry-account" className="field-label">
                    Account
                  </label>
                  <select
                    id="entry-account"
                    className="field-select"
                    value={entryAccountId}
                    onChange={(e) => setEntryAccountId(e.target.value)}
                    disabled={isRecording}
                    aria-invalid={Boolean(entryFieldErrors.accountId)}
                  >
                    {accounts.map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        {acc.name} (
                        {formatMinorToCurrency(
                          acc.current_balance_minor,
                          currencyCode,
                        )}
                        )
                      </option>
                    ))}
                  </select>
                  {entryFieldErrors.accountId && (
                    <span className="field-error">
                      {entryFieldErrors.accountId}
                    </span>
                  )}
                </div>

                <div className="field">
                  <label htmlFor="entry-amount" className="field-label">
                    Amount ({currencyCode})
                  </label>
                  <input
                    id="entry-amount"
                    type="text"
                    inputMode="decimal"
                    className="field-input tabular-nums"
                    value={entryAmountInput}
                    onChange={(e) => setEntryAmountInput(e.target.value)}
                    disabled={isRecording}
                    aria-invalid={Boolean(entryFieldErrors.amount)}
                    aria-describedby={
                      entryFieldErrors.amount ? "entry-amount-error" : undefined
                    }
                    placeholder="0.00"
                    required
                  />
                  {entryFieldErrors.amount && (
                    <span id="entry-amount-error" className="field-error">
                      {entryFieldErrors.amount}
                    </span>
                  )}
                </div>

                <div className="field">
                  <label htmlFor="entry-merchant" className="field-label">
                    Merchant or description
                  </label>
                  <input
                    id="entry-merchant"
                    type="text"
                    className="field-input"
                    value={entryMerchant}
                    onChange={(e) => setEntryMerchant(e.target.value)}
                    disabled={isRecording}
                    aria-invalid={Boolean(entryFieldErrors.merchantRaw)}
                    aria-describedby={
                      entryFieldErrors.merchantRaw
                        ? "entry-merchant-error"
                        : undefined
                    }
                    placeholder="e.g., Puregold Groceries or Client Retainer"
                    required
                  />
                  {entryFieldErrors.merchantRaw && (
                    <span id="entry-merchant-error" className="field-error">
                      {entryFieldErrors.merchantRaw}
                    </span>
                  )}
                </div>

                <div className="field">
                  <label htmlFor="entry-category" className="field-label">
                    Category
                  </label>
                  <select
                    id="entry-category"
                    className="field-select"
                    value={entryCategoryId}
                    onChange={(e) => setEntryCategoryId(e.target.value)}
                    disabled={isRecording}
                  >
                    <option value="">Auto-categorize via keyword rules</option>
                    {compatibleCategories.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="field">
                  <label htmlFor="entry-date" className="field-label">
                    Date
                  </label>
                  <input
                    id="entry-date"
                    type="date"
                    className="field-input tabular-nums"
                    value={entryDate}
                    onChange={(e) => setEntryDate(e.target.value)}
                    disabled={isRecording}
                    aria-invalid={Boolean(entryFieldErrors.occurredOn)}
                    required
                  />
                  {entryFieldErrors.occurredOn && (
                    <span className="field-error">
                      {entryFieldErrors.occurredOn}
                    </span>
                  )}
                </div>
              </div>

              <div style={{ marginTop: "var(--space-5)" }}>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={isRecording}
                >
                  {isRecording ? "Saving entry…" : "Record transaction"}
                </button>
              </div>
            </form>
          )}
        </section>
      )}

      {/* TAB 3: ACCOUNT TRANSFER */}
      {activeTab === "transfer" && (
        <section className="surface" aria-labelledby="transfer-heading">
          <h2 id="transfer-heading">Account-to-Account Transfer</h2>
          <p
            className="page-subtitle"
            style={{ marginBottom: "var(--space-4)" }}
          >
            Records paired Transfer Out and Transfer In entries atomically
            without inflating income or expense analytics.
          </p>

          {transferSuccess && (
            <div
              className="banner banner-success"
              role="status"
              style={{ marginBottom: "var(--space-4)" }}
            >
              {transferSuccess}
            </div>
          )}

          {transferError && (
            <div
              className="banner banner-error"
              role="alert"
              style={{ marginBottom: "var(--space-4)" }}
            >
              {transferError}
            </div>
          )}

          {accounts.length < 2 ? (
            <div className="empty-state">
              <div className="empty-state-title">
                At least two accounts required
              </div>
              <p className="empty-state-body">
                Create a second account in the Accounts section before recording
                internal transfers.
              </p>
            </div>
          ) : (
            <form onSubmit={handleTransferSubmit} noValidate>
              <div className="form-grid">
                <div className="field">
                  <label htmlFor="transfer-from" className="field-label">
                    From account
                  </label>
                  <select
                    id="transfer-from"
                    className="field-select"
                    value={fromAccountId}
                    onChange={(e) => setFromAccountId(e.target.value)}
                    disabled={isTransferring}
                    aria-invalid={Boolean(transferFieldErrors.fromAccountId)}
                  >
                    {accounts.map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        {acc.name} (
                        {formatMinorToCurrency(
                          acc.current_balance_minor,
                          currencyCode,
                        )}
                        )
                      </option>
                    ))}
                  </select>
                  {transferFieldErrors.fromAccountId && (
                    <span className="field-error">
                      {transferFieldErrors.fromAccountId}
                    </span>
                  )}
                </div>

                <div className="field">
                  <label htmlFor="transfer-to" className="field-label">
                    To account
                  </label>
                  <select
                    id="transfer-to"
                    className="field-select"
                    value={toAccountId}
                    onChange={(e) => setToAccountId(e.target.value)}
                    disabled={isTransferring}
                    aria-invalid={Boolean(transferFieldErrors.toAccountId)}
                  >
                    {accounts.map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        {acc.name} (
                        {formatMinorToCurrency(
                          acc.current_balance_minor,
                          currencyCode,
                        )}
                        )
                      </option>
                    ))}
                  </select>
                  {transferFieldErrors.toAccountId && (
                    <span className="field-error">
                      {transferFieldErrors.toAccountId}
                    </span>
                  )}
                </div>

                <div className="field">
                  <label htmlFor="transfer-amount" className="field-label">
                    Transfer amount ({currencyCode})
                  </label>
                  <input
                    id="transfer-amount"
                    type="text"
                    inputMode="decimal"
                    className="field-input tabular-nums"
                    value={transferAmountInput}
                    onChange={(e) => setTransferAmountInput(e.target.value)}
                    disabled={isTransferring}
                    aria-invalid={Boolean(transferFieldErrors.amount)}
                    placeholder="0.00"
                    required
                  />
                  {transferFieldErrors.amount && (
                    <span className="field-error">
                      {transferFieldErrors.amount}
                    </span>
                  )}
                </div>

                <div className="field">
                  <label htmlFor="transfer-date" className="field-label">
                    Transfer date
                  </label>
                  <input
                    id="transfer-date"
                    type="date"
                    className="field-input tabular-nums"
                    value={transferDate}
                    onChange={(e) => setTransferDate(e.target.value)}
                    disabled={isTransferring}
                    aria-invalid={Boolean(transferFieldErrors.occurredOn)}
                    required
                  />
                  {transferFieldErrors.occurredOn && (
                    <span className="field-error">
                      {transferFieldErrors.occurredOn}
                    </span>
                  )}
                </div>

                <div className="field">
                  <label htmlFor="transfer-note" className="field-label">
                    Memo (optional)
                  </label>
                  <input
                    id="transfer-note"
                    type="text"
                    className="field-input"
                    value={transferNote}
                    onChange={(e) => setTransferNote(e.target.value)}
                    disabled={isTransferring}
                    placeholder="e.g., Credit card payment or savings allocation"
                  />
                </div>
              </div>

              <div style={{ marginTop: "var(--space-5)" }}>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={isTransferring}
                >
                  {isTransferring ? "Recording transfer…" : "Record transfer"}
                </button>
              </div>
            </form>
          )}
        </section>
      )}

      {/* TAB 4: CSV IMPORT */}
      {activeTab === "import" && (
        <section className="surface" aria-labelledby="csv-import-heading">
          <h2 id="csv-import-heading">Import Bank Statement (CSV)</h2>
          <p
            className="page-subtitle"
            style={{ marginBottom: "var(--space-4)" }}
          >
            Upload a UTF-8 CSV file (up to 2 MB) with columns{" "}
            <code className="text-mono">occurred_on,merchant,amount</code> (or{" "}
            <code className="text-mono">date,description,amount</code>).
            Duplicate rows are skipped automatically.
          </p>

          {csvResult && (
            <div
              className="banner banner-success"
              role="status"
              style={{ marginBottom: "var(--space-4)" }}
            >
              Import complete: <strong>{csvResult.imported}</strong>{" "}
              transaction(s) added,{" "}
              <strong>{csvResult.skippedDuplicates}</strong> duplicate(s)
              skipped.
            </div>
          )}

          {(csvClientError || csvServerError) && (
            <div
              className="banner banner-error"
              role="alert"
              style={{ marginBottom: "var(--space-4)" }}
            >
              <p>{csvClientError || csvServerError}</p>

              {csvRowErrors.length > 0 && (
                <div
                  className="table-scroll"
                  style={{ marginTop: "var(--space-3)" }}
                >
                  <table className="ledger-table responsive-table">
                    <thead>
                      <tr>
                        <th scope="col">Row</th>
                        <th scope="col">Column</th>
                        <th scope="col">Validation Error</th>
                      </tr>
                    </thead>
                    <tbody>
                      {csvRowErrors.map((errItem, idx) => (
                        <tr
                          key={`${errItem.row ?? "r"}-${errItem.field ?? "f"}-${idx}`}
                        >
                          <td data-label="Row" className="tabular-nums">
                            {errItem.row !== undefined ? errItem.row : "—"}
                          </td>
                          <td data-label="Column" className="text-mono">
                            {errItem.field ?? "—"}
                          </td>
                          <td data-label="Validation Error">
                            {errItem.reason}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {accounts.length === 0 ? (
            <div className="empty-state">
              <div className="empty-state-title">
                No target account available
              </div>
              <p className="empty-state-body">
                Create an account in the Accounts section before importing CSV
                statements.
              </p>
            </div>
          ) : (
            <form onSubmit={handleCsvSubmit} noValidate>
              <div className="form-grid">
                <div className="field">
                  <label htmlFor="csv-account" className="field-label">
                    Target account
                  </label>
                  <select
                    id="csv-account"
                    className="field-select"
                    value={csvAccountId}
                    onChange={(e) => setCsvAccountId(e.target.value)}
                    disabled={isImportingCsv}
                  >
                    {accounts.map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        {acc.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="field">
                  <label htmlFor="csv-file" className="field-label">
                    CSV statement file (.csv, max 2 MB)
                  </label>
                  <input
                    ref={fileInputRef}
                    id="csv-file"
                    type="file"
                    accept=".csv,text/csv"
                    className="field-input"
                    onChange={handleCsvFileChange}
                    disabled={isImportingCsv}
                  />
                  {csvFile && (
                    <span className="field-hint tabular-nums">
                      Selected: {csvFile.name} (
                      {Math.max(1, Math.round(csvFile.size / 1024))} KB)
                    </span>
                  )}
                </div>
              </div>

              <div style={{ marginTop: "var(--space-5)" }}>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={isImportingCsv || !csvFile}
                >
                  {isImportingCsv
                    ? "Importing statement…"
                    : "Upload and import CSV"}
                </button>
              </div>
            </form>
          )}
        </section>
      )}

      {/* TAB 5: CATEGORIES & RULES */}
      {activeTab === "categories" && <CategoriesRulesPanel />}

      <ConfirmDialog
        open={pendingDeleteTx !== null}
        title="Delete ledger entry?"
        description={
          pendingDeleteTx
            ? `Are you sure you want to delete "${pendingDeleteTx.merchant_raw}" (${formatMinorToCurrency(pendingDeleteTx.amount_minor, currencyCode)}) on ${pendingDeleteTx.occurred_on}? Account balances will be recalculated.`
            : ""
        }
        confirmLabel="Delete entry"
        isDestructive
        isBusy={isDeletingTx}
        onConfirm={() => void handleConfirmDeleteTx()}
        onCancel={() => setPendingDeleteTx(null)}
      />
    </div>
  );
}
