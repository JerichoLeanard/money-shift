import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { accountsApi, type AccountDto } from "../api/accounts.api";
import { categoriesApi, type CategoryDto } from "../api/categories.api";
import { ApiClientError, type ApiFieldError } from "../api/client";
import {
  transactionsApi,
  type TransactionDto,
  type TransactionType,
} from "../api/transactions.api";
import { CategoriesRulesPanel } from "../components/CategoriesRulesPanel";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { useAuth } from "../context/AuthContext";
import {
  formatMinorToCurrency,
  parseMajorToMinor,
  toBigIntMinor,
} from "../utils/money";

type ActiveTab = "LEDGER" | "CATEGORIES";
type ActiveModal = "CREATE" | "TRANSFER" | "CSV" | null;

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

function parseDateParts(isoDate: string) {
  const [y, m, d] = isoDate.split("-").map(Number);
  const dateObj = new Date(y, (m || 1) - 1, d || 1);
  return {
    day: String(d || 1).padStart(2, "0"),
    weekday: dateObj.toLocaleDateString("en-US", { weekday: "long" }),
    monthYear: dateObj.toLocaleDateString("en-US", {
      month: "short",
      year: "numeric",
    }),
  };
}

export function TransactionsPage() {
  const { user } = useAuth();
  const currencyCode = user?.currency_code ?? "PHP";

  const [activeTab, setActiveTab] = useState<ActiveTab>("LEDGER");
  const [activeModal, setActiveModal] = useState<ActiveModal>(null);
  const modalDialogRef = useRef<HTMLDialogElement | null>(null);

  // Shared reference data
  const [accounts, setAccounts] = useState<AccountDto[]>([]);
  const [categories, setCategories] = useState<CategoryDto[]>([]);
  const [refError, setRefError] = useState<string | null>(null);

  // Ledger list & pagination state
  const [transactions, setTransactions] = useState<TransactionDto[]>([]);
  const [pagination, setPagination] = useState({
    page: 1,
    limit: 20,
    total: 0,
    totalPages: 1,
  });
  const [isLoadingLedger, setIsLoadingLedger] = useState(true);
  const [ledgerError, setLedgerError] = useState<string | null>(null);

  // Progressive disclosure filters
  const [searchQuery, setSearchQuery] = useState("");
  const [filterDrawerOpen, setFilterDrawerOpen] = useState(false);
  const [filterAccountId, setFilterAccountId] = useState("");
  const [filterCategoryId, setFilterCategoryId] = useState("");
  const [filterType, setFilterType] = useState<TransactionType | "">("");
  const [filterFrom, setFilterFrom] = useState("");
  const [filterTo, setFilterTo] = useState("");
  const [page, setPage] = useState(1);

  // Status banner on main page
  const [pageNotice, setPageNotice] = useState<string | null>(null);

  // Create transaction modal state
  const [txType, setTxType] = useState<"EXPENSE" | "INCOME">("EXPENSE");
  const [txAccountId, setTxAccountId] = useState("");
  const [txCategoryId, setTxCategoryId] = useState("");
  const [txAmountInput, setTxAmountInput] = useState("");
  const [txMerchant, setTxMerchant] = useState("");
  const [txDate, setTxDate] = useState(getTodayIsoDate);
  const [txFieldErrors, setTxFieldErrors] = useState<Record<string, string>>(
    {},
  );
  const [txError, setTxError] = useState<string | null>(null);
  const [isCreatingTx, setIsCreatingTx] = useState(false);

  // Transfer modal state
  const [fromAccountId, setFromAccountId] = useState("");
  const [toAccountId, setToAccountId] = useState("");
  const [transferAmountInput, setTransferAmountInput] = useState("");
  const [transferDate, setTransferDate] = useState(getTodayIsoDate);
  const [transferNote, setTransferNote] = useState("");
  const [transferFieldErrors, setTransferFieldErrors] = useState<
    Record<string, string>
  >({});
  const [transferError, setTransferError] = useState<string | null>(null);
  const [isTransferring, setIsTransferring] = useState(false);

  // CSV Import modal state
  const [csvAccountId, setCsvAccountId] = useState("");
  const [csvFile, setCsvFile] = useState<File | null>(null);
  const [csvError, setCsvError] = useState<string | null>(null);
  const [csvRowErrors, setCsvRowErrors] = useState<ApiFieldError[]>([]);
  const [isImportingCsv, setIsImportingCsv] = useState(false);
  const csvFileInputRef = useRef<HTMLInputElement | null>(null);

  // Delete confirmation dialog state
  const [pendingDeleteTx, setPendingDeleteTx] = useState<TransactionDto | null>(
    null,
  );
  const [isDeletingTx, setIsDeletingTx] = useState(false);
  const [deleteTxError, setDeleteTxError] = useState<string | null>(null);

  const loadReferenceData = useCallback(async () => {
    setRefError(null);
    try {
      const [accRes, catRes] = await Promise.all([
        accountsApi.list(),
        categoriesApi.listCategories(),
      ]);
      setAccounts(accRes.accounts);
      setCategories(catRes.categories);

      const firstAcc = accRes.accounts[0]?.id ?? "";
      const secondAcc = accRes.accounts[1]?.id ?? firstAcc;

      setTxAccountId((prev) =>
        prev && accRes.accounts.some((a) => a.id === prev) ? prev : firstAcc,
      );
      setCsvAccountId((prev) =>
        prev && accRes.accounts.some((a) => a.id === prev) ? prev : firstAcc,
      );
      setFromAccountId((prev) =>
        prev && accRes.accounts.some((a) => a.id === prev) ? prev : firstAcc,
      );
      setToAccountId((prev) =>
        prev && accRes.accounts.some((a) => a.id === prev) ? prev : secondAcc,
      );
    } catch (err: unknown) {
      setRefError(
        err instanceof ApiClientError
          ? err.message
          : "Unable to load accounts and categories.",
      );
    }
  }, []);

  const loadLedger = useCallback(async () => {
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
        limit: 20,
      });
      setTransactions(data.transactions);
      setPagination(data.pagination);
    } catch (err: unknown) {
      setLedgerError(
        err instanceof ApiClientError
          ? err.message
          : "Unable to load transactions right now.",
      );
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
    if (activeTab === "LEDGER") {
      void loadLedger();
    }
  }, [activeTab, loadLedger]);

  // Sync <dialog> open/close state
  useEffect(() => {
    const dialog = modalDialogRef.current;
    if (!dialog) return;

    if (activeModal !== null) {
      if (!dialog.open) {
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [activeModal]);

  const compatibleCategories = useMemo(
    () => categories.filter((c) => c.kind === txType),
    [categories, txType],
  );

  useEffect(() => {
    if (
      txCategoryId &&
      !compatibleCategories.some((c) => c.id === txCategoryId)
    ) {
      setTxCategoryId("");
    }
  }, [compatibleCategories, txCategoryId]);

  const visibleTransactions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return transactions;
    return transactions.filter(
      (tx) =>
        tx.merchant_raw.toLowerCase().includes(q) ||
        tx.account_name.toLowerCase().includes(q) ||
        (tx.category_name ?? "").toLowerCase().includes(q),
    );
  }, [transactions, searchQuery]);

  useEffect(() => {
    const onFab = (event: Event) => {
      event.preventDefault();
      setActiveModal("CREATE");
    };
    window.addEventListener("money-shift:fab", onFab);
    return () => window.removeEventListener("money-shift:fab", onFab);
  }, []);

  const periodFlow = useMemo(() => {
    let inflows = 0n;
    let outflows = 0n;
    for (const tx of visibleTransactions) {
      const amt = toBigIntMinor(tx.amount_minor);
      if (isInflowType(tx.type)) inflows += amt;
      else outflows += amt;
    }
    return { inflows, outflows, net: inflows - outflows };
  }, [visibleTransactions]);

  const dailyGroups = useMemo(() => {
    const map = new Map<
      string,
      { isoDate: string; transactions: TransactionDto[]; dailyNet: bigint }
    >();
    for (const tx of visibleTransactions) {
      let group = map.get(tx.occurred_on);
      if (!group) {
        group = { isoDate: tx.occurred_on, transactions: [], dailyNet: 0n };
        map.set(tx.occurred_on, group);
      }
      group.transactions.push(tx);
      const amt = toBigIntMinor(tx.amount_minor);
      group.dailyNet += isInflowType(tx.type) ? amt : -amt;
    }
    return [...map.values()].sort((a, b) => b.isoDate.localeCompare(a.isoDate));
  }, [visibleTransactions]);

  const activeFilterCount =
    (filterAccountId ? 1 : 0) +
    (filterCategoryId ? 1 : 0) +
    (filterType ? 1 : 0) +
    (filterFrom ? 1 : 0) +
    (filterTo ? 1 : 0);

  const accountNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const a of accounts) map.set(a.id, a.name);
    return map;
  }, [accounts]);

  const categoryNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of categories) map.set(c.id, c.name);
    return map;
  }, [categories]);

  function openModal(modal: ActiveModal) {
    setPageNotice(null);
    setTxError(null);
    setTxFieldErrors({});
    setTransferError(null);
    setTransferFieldErrors({});
    setCsvError(null);
    setCsvRowErrors([]);
    setActiveModal(modal);
  }

  function closeModal() {
    setActiveModal(null);
  }

  function handleResetFilters() {
    setSearchQuery("");
    setFilterAccountId("");
    setFilterCategoryId("");
    setFilterType("");
    setFilterFrom("");
    setFilterTo("");
    setPage(1);
  }

  async function handleCreateTransaction(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setTxError(null);

    const nextErrors: Record<string, string> = {};
    if (!txAccountId) nextErrors.accountId = "Select an account.";

    const parsed = parseMajorToMinor(txAmountInput, {
      allowNegative: false,
      allowZero: false,
    });
    if (!parsed.ok) nextErrors.amount = parsed.error;

    const trimmedMerchant = txMerchant.trim();
    if (!trimmedMerchant) {
      nextErrors.merchantRaw = "Merchant or note is required.";
    }
    if (!txDate) nextErrors.occurredOn = "Date is required.";

    if (Object.keys(nextErrors).length > 0 || !parsed.ok) {
      setTxFieldErrors(nextErrors);
      return;
    }

    setTxFieldErrors({});
    setIsCreatingTx(true);

    try {
      const res = await transactionsApi.create({
        accountId: txAccountId,
        categoryId: txCategoryId || null,
        type: txType,
        amountMinor: parsed.minor,
        merchantRaw: trimmedMerchant,
        occurredOn: txDate,
      });

      const assignedCategory = res.transaction.category_name
        ? ` (${res.transaction.category_name})`
        : " (Uncategorized)";
      setTxAmountInput("");
      setTxMerchant("");
      setTxCategoryId("");
      setPageNotice(
        `Recorded ${formatTransactionType(res.transaction.type)} for "${trimmedMerchant}"${assignedCategory}.`,
      );
      closeModal();
      setPage(1);
      await loadLedger();
    } catch (err: unknown) {
      if (err instanceof ApiClientError) {
        const mapped: Record<string, string> = {};
        for (const item of err.details) {
          if (item.field) mapped[item.field] = item.reason;
        }
        setTxFieldErrors(mapped);
        setTxError(err.message);
      } else {
        setTxError("Unable to record transaction right now.");
      }
    } finally {
      setIsCreatingTx(false);
    }
  }

  async function handleCreateTransfer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setTransferError(null);

    const nextErrors: Record<string, string> = {};
    if (!fromAccountId) nextErrors.fromAccountId = "Select source account.";
    if (!toAccountId) nextErrors.toAccountId = "Select destination account.";
    if (fromAccountId && toAccountId && fromAccountId === toAccountId) {
      nextErrors.toAccountId =
        "Source and destination accounts must be different.";
    }

    const parsed = parseMajorToMinor(transferAmountInput, {
      allowNegative: false,
      allowZero: false,
    });
    if (!parsed.ok) nextErrors.amount = parsed.error;
    if (!transferDate) nextErrors.occurredOn = "Transfer date is required.";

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
      setPageNotice("Transfer recorded across both accounts.");
      closeModal();
      setPage(1);
      await loadLedger();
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

  async function handleCsvSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCsvError(null);
    setCsvRowErrors([]);

    if (!csvAccountId) {
      setCsvError("Select a target account for the CSV import.");
      return;
    }
    if (!csvFile) {
      setCsvError("Choose a .csv statement file to upload.");
      return;
    }

    setIsImportingCsv(true);

    try {
      const res = await transactionsApi.importCsv(csvAccountId, csvFile);
      setCsvFile(null);
      if (csvFileInputRef.current) {
        csvFileInputRef.current.value = "";
      }
      setPageNotice(
        `CSV import complete: ${res.imported} transaction(s) imported, ${res.skippedDuplicates} duplicate row(s) skipped.`,
      );
      closeModal();
      setPage(1);
      await loadLedger();
    } catch (err: unknown) {
      if (err instanceof ApiClientError) {
        setCsvError(err.message);
        setCsvRowErrors(err.details);
      } else {
        setCsvError("Unable to import CSV file right now.");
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
      await loadLedger();
    } catch (err: unknown) {
      setPendingDeleteTx(null);
      setDeleteTxError(
        err instanceof ApiClientError
          ? err.message
          : "Unable to delete transaction.",
      );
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
            Record inflows and outflows, transfer between wallets, and manage
            auto-categorization.
          </p>
        </div>

        <div className="inline-actions">
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => openModal("CREATE")}
          >
            + Add Transaction
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => openModal("TRANSFER")}
          >
            Transfer
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => openModal("CSV")}
          >
            Import CSV
          </button>
        </div>
      </header>

      {/* Segmented Workspace Switcher */}
      <div
        className="segmented-toggle"
        role="tablist"
        aria-label="Transactions workspace sections"
        style={{ marginBottom: "var(--space-5)" }}
      >
        <button
          type="button"
          role="tab"
          className="segmented-btn"
          aria-selected={activeTab === "LEDGER"}
          aria-pressed={activeTab === "LEDGER"}
          onClick={() => setActiveTab("LEDGER")}
        >
          Ledger ({pagination.total})
        </button>
        <button
          type="button"
          role="tab"
          className="segmented-btn"
          aria-selected={activeTab === "CATEGORIES"}
          aria-pressed={activeTab === "CATEGORIES"}
          onClick={() => {
            setActiveTab("CATEGORIES");
            void loadReferenceData();
          }}
        >
          Categories &amp; Rules
        </button>
      </div>

      {refError && (
        <div
          className="banner banner-warning"
          role="alert"
          style={{ marginBottom: "var(--space-4)" }}
        >
          {refError}
        </div>
      )}

      {pageNotice && (
        <div
          className="banner banner-success"
          role="status"
          style={{ marginBottom: "var(--space-4)" }}
        >
          {pageNotice}
        </div>
      )}

      {activeTab === "LEDGER" && !isLoadingLedger && !ledgerError && (
        <section
          className="bento-hero bento-hero-teal"
          style={{ marginBottom: "var(--space-5)" }}
          aria-label="Current page net flow"
        >
          <div className="bento-kicker">VISIBLE LEDGER NET FLOW</div>
          <div
            className={
              periodFlow.net < 0n
                ? "bento-hero-value money-negative"
                : "bento-hero-value money-positive"
            }
          >
            {formatMinorToCurrency(periodFlow.net, currencyCode, {
              showPlusSign: true,
            })}
          </div>
          <p className="bento-hero-caption tabular-nums">
            Inflows{" "}
            <strong className="money-positive">
              {formatMinorToCurrency(periodFlow.inflows, currencyCode)}
            </strong>{" "}
            · Outflows{" "}
            <strong className="money-negative">
              {formatMinorToCurrency(periodFlow.outflows, currencyCode)}
            </strong>{" "}
            across {visibleTransactions.length} visible entry/entries.
          </p>
        </section>
      )}

      {activeTab === "LEDGER" && (
        <section
          className="surface surface-mobile-flat"
          aria-labelledby="ledger-heading"
        >
          <div
            className="section-header-row"
            style={{ marginBottom: "var(--space-3)" }}
          >
            <h2 id="ledger-heading">Ledger Entries</h2>
            <span className="field-hint tabular-nums">
              {pagination.total} total
            </span>
          </div>

          {/* Compact Single-Row Filter Toolbar */}
          <div className="toolbar-row">
            <div className="toolbar-search">
              <label htmlFor="tx-quick-search" className="sr-only">
                Search merchant, wallet, or category
              </label>
              <input
                id="tx-quick-search"
                type="search"
                className="field-input"
                placeholder="Search merchant, wallet, or category…"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>

            <button
              type="button"
              className="btn btn-secondary"
              aria-expanded={filterDrawerOpen}
              onClick={() => setFilterDrawerOpen((prev) => !prev)}
            >
              Filters
              {activeFilterCount > 0 && (
                <span className="count-pill">{activeFilterCount}</span>
              )}
            </button>
          </div>

          {/* Expandable Filter Drawer */}
          {filterDrawerOpen && (
            <div className="filter-drawer">
              <div className="form-grid">
                <div className="field">
                  <label htmlFor="filter-account" className="field-label">
                    Wallet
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
                    <option value="">All wallets</option>
                    {accounts.map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        {acc.name}
                      </option>
                    ))}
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
                  <label htmlFor="filter-type" className="field-label">
                    Type
                  </label>
                  <select
                    id="filter-type"
                    className="field-select"
                    value={filterType}
                    onChange={(e) => {
                      setFilterType(e.target.value as TransactionType | "");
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

              {activeFilterCount > 0 && (
                <div
                  className="inline-actions"
                  style={{
                    justifyContent: "flex-end",
                    marginTop: "var(--space-3)",
                  }}
                >
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={handleResetFilters}
                  >
                    Reset all filters
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Removable Active Filter Chips */}
          {activeFilterCount > 0 && (
            <div className="filter-chip-row" aria-label="Active ledger filters">
              {filterAccountId && (
                <button
                  type="button"
                  className="filter-chip"
                  onClick={() => {
                    setFilterAccountId("");
                    setPage(1);
                  }}
                >
                  Wallet: {accountNameById.get(filterAccountId) ?? "Selected"} ×
                </button>
              )}
              {filterCategoryId && (
                <button
                  type="button"
                  className="filter-chip"
                  onClick={() => {
                    setFilterCategoryId("");
                    setPage(1);
                  }}
                >
                  Category:{" "}
                  {categoryNameById.get(filterCategoryId) ?? "Selected"} ×
                </button>
              )}
              {filterType && (
                <button
                  type="button"
                  className="filter-chip"
                  onClick={() => {
                    setFilterType("");
                    setPage(1);
                  }}
                >
                  Type: {formatTransactionType(filterType)} ×
                </button>
              )}
              {filterFrom && (
                <button
                  type="button"
                  className="filter-chip"
                  onClick={() => {
                    setFilterFrom("");
                    setPage(1);
                  }}
                >
                  From: {filterFrom} ×
                </button>
              )}
              {filterTo && (
                <button
                  type="button"
                  className="filter-chip"
                  onClick={() => {
                    setFilterTo("");
                    setPage(1);
                  }}
                >
                  To: {filterTo} ×
                </button>
              )}
            </div>
          )}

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
              Loading ledger entries…
            </p>
          )}

          {!isLoadingLedger && ledgerError && (
            <div className="banner banner-error" role="alert">
              <p>{ledgerError}</p>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                style={{ marginTop: "var(--space-3)" }}
                onClick={() => void loadLedger()}
              >
                Retry
              </button>
            </div>
          )}

          {!isLoadingLedger &&
            !ledgerError &&
            visibleTransactions.length === 0 && (
              <div className="empty-state">
                <div className="empty-state-title">
                  No matching transactions found
                </div>
                <p className="empty-state-body">
                  Click <strong>+ Add Transaction</strong> above or clear active
                  filters to view your ledger.
                </p>
              </div>
            )}

          {!isLoadingLedger &&
            !ledgerError &&
            visibleTransactions.length > 0 && (
              <>
                {/* Desktop Table */}
                <div className="desktop-only">
                  <table className="ledger-table">
                    <thead>
                      <tr>
                        <th scope="col">Date</th>
                        <th scope="col">Merchant &amp; Wallet</th>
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
                      {visibleTransactions.map((tx) => {
                        const inflow = isInflowType(tx.type);
                        const signedMinor = inflow
                          ? tx.amount_minor
                          : -tx.amount_minor;

                        return (
                          <tr key={tx.id}>
                            <td className="tabular-nums text-secondary">
                              {tx.occurred_on}
                            </td>
                            <td>
                              <div className="cell-primary">
                                {tx.merchant_raw}
                              </div>
                              <div className="cell-sub">
                                {tx.account_name}
                                {tx.recurring_rule_id ? " · Recurring" : ""}
                              </div>
                            </td>
                            <td>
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
                              className={
                                inflow
                                  ? "col-num money-nowrap money-positive"
                                  : "col-num money-nowrap money-negative"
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
                            <td className="col-num">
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

                {/* Chronological Daily Transaction Cards (Mobile) */}
                <div className="mobile-only card-list">
                  {dailyGroups.map((group) => {
                    const dateParts = parseDateParts(group.isoDate);
                    return (
                      <article key={group.isoDate} className="daily-tx-card">
                        <div className="daily-tx-header">
                          <div className="daily-tx-date-group">
                            <span className="daily-tx-day">
                              {dateParts.day}
                            </span>
                            <div className="daily-tx-month-stack">
                              <strong style={{ color: "var(--ink-primary)" }}>
                                {dateParts.weekday}
                              </strong>
                              <span>{dateParts.monthYear}</span>
                            </div>
                          </div>
                          <span
                            className={
                              group.dailyNet < 0n
                                ? "data-card-amount money-negative"
                                : "data-card-amount money-positive"
                            }
                          >
                            {formatMinorToCurrency(
                              group.dailyNet,
                              currencyCode,
                              {
                                showPlusSign: true,
                              },
                            )}
                          </span>
                        </div>

                        <div>
                          {group.transactions.map((tx) => {
                            const inflow = isInflowType(tx.type);
                            const signedMinor = inflow
                              ? tx.amount_minor
                              : -tx.amount_minor;
                            return (
                              <div key={tx.id} className="daily-tx-row">
                                <div className="daily-tx-left">
                                  <span
                                    className={
                                      tx.type === "INCOME"
                                        ? "tx-icon-circle tx-icon-income"
                                        : tx.type === "EXPENSE"
                                          ? "tx-icon-circle tx-icon-expense"
                                          : "tx-icon-circle tx-icon-transfer"
                                    }
                                    aria-hidden="true"
                                  >
                                    {tx.type === "INCOME"
                                      ? "+"
                                      : tx.type === "EXPENSE"
                                        ? "−"
                                        : "⇄"}
                                  </span>
                                  <div style={{ minWidth: 0 }}>
                                    <div className="data-card-title">
                                      {tx.merchant_raw}
                                    </div>
                                    <div className="data-card-meta">
                                      <span>{tx.account_name}</span>
                                      <span>•</span>
                                      <span>
                                        {tx.category_name ??
                                          formatTransactionType(tx.type)}
                                      </span>
                                    </div>
                                  </div>
                                </div>

                                <div style={{ textAlign: "right" }}>
                                  <div
                                    className={
                                      inflow
                                        ? "data-card-amount money-positive"
                                        : "data-card-amount money-negative"
                                    }
                                  >
                                    {formatMinorToCurrency(
                                      signedMinor,
                                      currencyCode,
                                      { showPlusSign: true },
                                    )}
                                  </div>
                                  <button
                                    type="button"
                                    className="field-hint"
                                    style={{
                                      background: "transparent",
                                      border: "none",
                                      cursor: "pointer",
                                      padding: "2px 0",
                                      textDecoration: "underline",
                                    }}
                                    onClick={() => {
                                      setDeleteTxError(null);
                                      setPendingDeleteTx(tx);
                                    }}
                                  >
                                    Delete
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </article>
                    );
                  })}
                </div>

                <div className="pagination-bar">
                  <span className="text-secondary tabular-nums">
                    Page {pagination.page} of{" "}
                    {Math.max(1, pagination.totalPages)} ({pagination.total}{" "}
                    entries)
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
      )}

      {activeTab === "CATEGORIES" && <CategoriesRulesPanel />}

      {/* Progressive Disclosure Modal for Create / Transfer / CSV Import */}
      <dialog
        ref={modalDialogRef}
        className="ledger-dialog"
        style={{ width: "min(520px, calc(100vw - 32px))" }}
        onClose={closeModal}
        aria-labelledby="tx-modal-title"
      >
        <div className="dialog-body">
          <div className="modal-header">
            <h2 id="tx-modal-title">
              {activeModal === "CREATE"
                ? "Add Transaction"
                : activeModal === "TRANSFER"
                  ? "Account Transfer"
                  : "Import Bank CSV"}
            </h2>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={closeModal}
              disabled={isCreatingTx || isTransferring || isImportingCsv}
            >
              Close
            </button>
          </div>

          {/* Modal 1: Add Income / Expense */}
          {activeModal === "CREATE" && (
            <>
              {txError && (
                <div
                  className="banner banner-error"
                  role="alert"
                  style={{ marginBottom: "var(--space-4)" }}
                >
                  {txError}
                </div>
              )}

              {accounts.length === 0 ? (
                <div className="empty-state">
                  <div className="empty-state-title">No wallets available</div>
                  <p className="empty-state-body">
                    Create a wallet in Settings before recording transactions.
                  </p>
                </div>
              ) : (
                <form
                  className="form-stack"
                  onSubmit={handleCreateTransaction}
                  noValidate
                >
                  <div className="form-grid">
                    <div className="field">
                      <label htmlFor="tx-type" className="field-label">
                        Type
                      </label>
                      <select
                        id="tx-type"
                        className="field-select"
                        value={txType}
                        onChange={(e) =>
                          setTxType(e.target.value as "EXPENSE" | "INCOME")
                        }
                        disabled={isCreatingTx}
                      >
                        <option value="EXPENSE">Expense (Outflow)</option>
                        <option value="INCOME">Income (Inflow)</option>
                      </select>
                    </div>

                    <div className="field">
                      <label htmlFor="tx-account" className="field-label">
                        Wallet
                      </label>
                      <select
                        id="tx-account"
                        className="field-select"
                        value={txAccountId}
                        onChange={(e) => setTxAccountId(e.target.value)}
                        disabled={isCreatingTx}
                        aria-invalid={Boolean(txFieldErrors.accountId)}
                      >
                        {accounts.map((acc) => (
                          <option key={acc.id} value={acc.id}>
                            {acc.name}
                          </option>
                        ))}
                      </select>
                      {txFieldErrors.accountId && (
                        <span className="field-error">
                          {txFieldErrors.accountId}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="form-grid">
                    <div className="field">
                      <label htmlFor="tx-amount" className="field-label">
                        Amount ({currencyCode})
                      </label>
                      <input
                        id="tx-amount"
                        type="text"
                        inputMode="decimal"
                        className="field-input tabular-nums"
                        value={txAmountInput}
                        onChange={(e) => setTxAmountInput(e.target.value)}
                        disabled={isCreatingTx}
                        aria-invalid={Boolean(txFieldErrors.amount)}
                        placeholder="0.00"
                        required
                      />
                      {txFieldErrors.amount && (
                        <span className="field-error">
                          {txFieldErrors.amount}
                        </span>
                      )}
                    </div>

                    <div className="field">
                      <label htmlFor="tx-date" className="field-label">
                        Date
                      </label>
                      <input
                        id="tx-date"
                        type="date"
                        className="field-input tabular-nums"
                        value={txDate}
                        onChange={(e) => setTxDate(e.target.value)}
                        disabled={isCreatingTx}
                        aria-invalid={Boolean(txFieldErrors.occurredOn)}
                        required
                      />
                      {txFieldErrors.occurredOn && (
                        <span className="field-error">
                          {txFieldErrors.occurredOn}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="field">
                    <label htmlFor="tx-merchant" className="field-label">
                      Merchant or description
                    </label>
                    <input
                      id="tx-merchant"
                      type="text"
                      className="field-input"
                      value={txMerchant}
                      onChange={(e) => setTxMerchant(e.target.value)}
                      disabled={isCreatingTx}
                      aria-invalid={Boolean(txFieldErrors.merchantRaw)}
                      placeholder="e.g., Puregold Supermarket"
                      required
                    />
                    {txFieldErrors.merchantRaw && (
                      <span className="field-error">
                        {txFieldErrors.merchantRaw}
                      </span>
                    )}
                  </div>

                  <div className="field">
                    <label htmlFor="tx-category" className="field-label">
                      Category (optional)
                    </label>
                    <select
                      id="tx-category"
                      className="field-select"
                      value={txCategoryId}
                      onChange={(e) => setTxCategoryId(e.target.value)}
                      disabled={isCreatingTx}
                    >
                      <option value="">
                        Auto-categorize via keyword rules
                      </option>
                      {compatibleCategories.map((cat) => (
                        <option key={cat.id} value={cat.id}>
                          {cat.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="dialog-actions">
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={closeModal}
                      disabled={isCreatingTx}
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="btn btn-primary"
                      disabled={isCreatingTx}
                    >
                      {isCreatingTx ? "Saving…" : "Record transaction"}
                    </button>
                  </div>
                </form>
              )}
            </>
          )}

          {/* Modal 2: Account Transfer */}
          {activeModal === "TRANSFER" && (
            <>
              <p
                className="page-subtitle"
                style={{ marginBottom: "var(--space-4)" }}
              >
                Creates paired transfer legs excluded from monthly income and
                expense analytics.
              </p>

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
                  <div className="empty-state-title">Two wallets required</div>
                  <p className="empty-state-body">
                    Create at least two wallets in Settings before recording a
                    transfer.
                  </p>
                </div>
              ) : (
                <form
                  className="form-stack"
                  onSubmit={handleCreateTransfer}
                  noValidate
                >
                  <div className="form-grid">
                    <div className="field">
                      <label htmlFor="transfer-from" className="field-label">
                        From wallet
                      </label>
                      <select
                        id="transfer-from"
                        className="field-select"
                        value={fromAccountId}
                        onChange={(e) => setFromAccountId(e.target.value)}
                        disabled={isTransferring}
                        aria-invalid={Boolean(
                          transferFieldErrors.fromAccountId,
                        )}
                      >
                        {accounts.map((acc) => (
                          <option key={acc.id} value={acc.id}>
                            {acc.name}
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
                        To wallet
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
                            {acc.name}
                          </option>
                        ))}
                      </select>
                      {transferFieldErrors.toAccountId && (
                        <span className="field-error">
                          {transferFieldErrors.toAccountId}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="form-grid">
                    <div className="field">
                      <label htmlFor="transfer-amount" className="field-label">
                        Amount ({currencyCode})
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
                        Date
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
                  </div>

                  <div className="field">
                    <label htmlFor="transfer-note" className="field-label">
                      Note (optional)
                    </label>
                    <input
                      id="transfer-note"
                      type="text"
                      className="field-input"
                      value={transferNote}
                      onChange={(e) => setTransferNote(e.target.value)}
                      disabled={isTransferring}
                      placeholder="e.g., Monthly emergency fund sweep"
                    />
                  </div>

                  <div className="dialog-actions">
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={closeModal}
                      disabled={isTransferring}
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="btn btn-primary"
                      disabled={isTransferring}
                    >
                      {isTransferring ? "Transferring…" : "Record transfer"}
                    </button>
                  </div>
                </form>
              )}
            </>
          )}

          {/* Modal 3: Import CSV */}
          {activeModal === "CSV" && (
            <>
              <p
                className="page-subtitle"
                style={{ marginBottom: "var(--space-4)" }}
              >
                Upload UTF-8 CSV with headers{" "}
                <code className="text-mono">occurred_on, amount, merchant</code>{" "}
                (signed amounts, e.g. <code className="text-mono">-450.50</code>
                ).
              </p>

              {csvError && (
                <div
                  className="banner banner-error"
                  role="alert"
                  style={{ marginBottom: "var(--space-4)" }}
                >
                  <p>
                    <strong>{csvError}</strong>
                  </p>
                  {csvRowErrors.length > 0 && (
                    <ul
                      style={{
                        margin: "var(--space-2) 0 0",
                        paddingLeft: "var(--space-4)",
                        fontSize: "var(--text-caption)",
                      }}
                    >
                      {csvRowErrors.map((errItem, idx) => (
                        <li key={idx}>
                          {errItem.row !== undefined
                            ? `Row ${errItem.row}`
                            : "File"}
                          {errItem.field ? ` (${errItem.field})` : ""}:{" "}
                          {errItem.reason}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              {accounts.length === 0 ? (
                <div className="empty-state">
                  <div className="empty-state-title">No wallets available</div>
                  <p className="empty-state-body">
                    Create a wallet in Settings before importing CSV statements.
                  </p>
                </div>
              ) : (
                <form
                  className="form-stack"
                  onSubmit={handleCsvSubmit}
                  noValidate
                >
                  <div className="field">
                    <label htmlFor="csv-account" className="field-label">
                      Target wallet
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
                      Statement file (.csv, max 2 MB)
                    </label>
                    <input
                      ref={csvFileInputRef}
                      id="csv-file"
                      type="file"
                      accept=".csv,text/csv"
                      className="field-input"
                      onChange={(e) => setCsvFile(e.target.files?.[0] ?? null)}
                      disabled={isImportingCsv}
                    />
                  </div>

                  <div className="dialog-actions">
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={closeModal}
                      disabled={isImportingCsv}
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="btn btn-primary"
                      disabled={isImportingCsv || !csvFile}
                    >
                      {isImportingCsv ? "Importing…" : "Import CSV"}
                    </button>
                  </div>
                </form>
              )}
            </>
          )}
        </div>
      </dialog>

      <ConfirmDialog
        open={pendingDeleteTx !== null}
        title="Delete ledger entry?"
        description={
          pendingDeleteTx
            ? pendingDeleteTx.transfer_group_id
              ? `Deleting "${pendingDeleteTx.merchant_raw}" will atomically delete BOTH paired transfer entries and reverse BOTH account balances.`
              : `Are you sure you want to delete "${pendingDeleteTx.merchant_raw}" (${formatMinorToCurrency(pendingDeleteTx.amount_minor, currencyCode)})? The account balance will be reversed automatically.`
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
