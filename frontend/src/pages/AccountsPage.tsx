import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  accountsApi,
  type AccountDto,
  type AccountType,
} from "../api/accounts.api";
import { categoriesApi, type CategoryDto } from "../api/categories.api";
import { ApiClientError } from "../api/client";
import {
  transactionsApi,
  type TransactionDto,
  type TransactionType,
} from "../api/transactions.api";
import { useAuth } from "../context/AuthContext";
import { formatMinorToCurrency, toBigIntMinor } from "../utils/money";

function formatAccountType(type: AccountType): string {
  switch (type) {
    case "CHECKING":
      return "Checking";
    case "SAVINGS":
      return "Savings";
    case "CASH":
      return "Cash";
    case "CREDIT":
      return "Credit Card";
  }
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

function isInflowType(type: TransactionType): boolean {
  return type === "INCOME" || type === "TRANSFER_IN";
}

export function AccountsPage() {
  const { user } = useAuth();
  const currencyCode = user?.currency_code ?? "PHP";

  // Accounts state
  const [accounts, setAccounts] = useState<AccountDto[]>([]);
  const [liquidBalanceMinor, setLiquidBalanceMinor] = useState<number>(0);
  const [isLoadingAccounts, setIsLoadingAccounts] = useState(true);
  const [accountsError, setAccountsError] = useState<string | null>(null);
  const [selectedAccountId, setSelectedAccountId] = useState<string | null>(
    null,
  );

  // Inline edit state for selected account
  const [isEditing, setIsEditing] = useState(false);
  const [editName, setEditName] = useState("");
  const [editIsLiquid, setEditIsLiquid] = useState(true);
  const [editError, setEditError] = useState<string | null>(null);
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  // Categories for filter dropdown
  const [categories, setCategories] = useState<CategoryDto[]>([]);

  // Account-scoped transactions & filters
  const [transactions, setTransactions] = useState<TransactionDto[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [isLoadingTx, setIsLoadingTx] = useState(false);
  const [txError, setTxError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState("");
  const [filterDrawerOpen, setFilterDrawerOpen] = useState(false);
  const [filterType, setFilterType] = useState<TransactionType | "">("");
  const [filterCategoryId, setFilterCategoryId] = useState("");
  const [filterFrom, setFilterFrom] = useState("");
  const [filterTo, setFilterTo] = useState("");

  const loadAccounts = useCallback(async () => {
    setIsLoadingAccounts(true);
    setAccountsError(null);
    try {
      const data = await accountsApi.list();
      setAccounts(data.accounts);
      setLiquidBalanceMinor(data.liquidBalanceMinor);
      setSelectedAccountId((prev) => {
        if (prev && data.accounts.some((a) => a.id === prev)) return prev;
        return data.accounts[0]?.id ?? null;
      });
    } catch (err: unknown) {
      setAccountsError(
        err instanceof ApiClientError
          ? err.message
          : "Unable to load accounts right now.",
      );
    } finally {
      setIsLoadingAccounts(false);
    }
  }, []);

  useEffect(() => {
    void loadAccounts();
    categoriesApi
      .listCategories()
      .then((res) => setCategories(res.categories))
      .catch(() => {
        // Non-blocking: category filter remains optional
      });
  }, [loadAccounts]);

  const selectedAccount = useMemo(
    () => accounts.find((a) => a.id === selectedAccountId) ?? null,
    [accounts, selectedAccountId],
  );

  // Reset inline edit mode when switching accounts
  useEffect(() => {
    setIsEditing(false);
    setEditError(null);
  }, [selectedAccountId]);

  const loadAccountTransactions = useCallback(async () => {
    if (!selectedAccountId) {
      setTransactions([]);
      setTotalCount(0);
      return;
    }

    setIsLoadingTx(true);
    setTxError(null);
    try {
      const res = await transactionsApi.list({
        accountId: selectedAccountId,
        type: filterType || undefined,
        categoryId: filterCategoryId || undefined,
        from: filterFrom || undefined,
        to: filterTo || undefined,
        page: 1,
        limit: 50,
      });
      setTransactions(res.transactions);
      setTotalCount(res.pagination.total);
    } catch (err: unknown) {
      setTxError(
        err instanceof ApiClientError
          ? err.message
          : "Unable to load account transactions.",
      );
    } finally {
      setIsLoadingTx(false);
    }
  }, [selectedAccountId, filterType, filterCategoryId, filterFrom, filterTo]);

  useEffect(() => {
    void loadAccountTransactions();
  }, [loadAccountTransactions]);

  // Client-side merchant/category search over the fetched account transactions
  const visibleTransactions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return transactions;
    return transactions.filter(
      (tx) =>
        tx.merchant_raw.toLowerCase().includes(q) ||
        (tx.category_name ?? "").toLowerCase().includes(q),
    );
  }, [transactions, searchQuery]);

  // Exact BigInt cashflow summary for the selected account's visible activity
  const cashflowSummary = useMemo(() => {
    let inflows = 0n;
    let outflows = 0n;
    for (const tx of visibleTransactions) {
      const amt = toBigIntMinor(tx.amount_minor);
      if (isInflowType(tx.type)) {
        inflows += amt;
      } else {
        outflows += amt;
      }
    }
    return {
      inflows,
      outflows,
      net: inflows - outflows,
    };
  }, [visibleTransactions]);

  const activeFilterCount =
    (filterType ? 1 : 0) +
    (filterCategoryId ? 1 : 0) +
    (filterFrom ? 1 : 0) +
    (filterTo ? 1 : 0);

  function clearAllFilters() {
    setSearchQuery("");
    setFilterType("");
    setFilterCategoryId("");
    setFilterFrom("");
    setFilterTo("");
  }

  function startEditing(account: AccountDto) {
    setEditName(account.name);
    setEditIsLiquid(account.is_liquid);
    setEditError(null);
    setIsEditing(true);
  }

  async function handleSaveEdit() {
    if (!selectedAccount) return;
    const trimmed = editName.trim();
    if (!trimmed) {
      setEditError("Account name cannot be empty.");
      return;
    }

    setIsSavingEdit(true);
    setEditError(null);
    try {
      await accountsApi.update(selectedAccount.id, {
        name: trimmed,
        isLiquid: editIsLiquid,
      });
      setIsEditing(false);
      await loadAccounts();
    } catch (err: unknown) {
      setEditError(
        err instanceof ApiClientError
          ? err.message
          : "Unable to save account changes.",
      );
    } finally {
      setIsSavingEdit(false);
    }
  }

  const categoryNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of categories) map.set(c.id, c.name);
    return map;
  }, [categories]);

  return (
    <div>
      <header className="page-header">
        <div>
          <h1>Accounts</h1>
          <p className="page-subtitle">
            Select a wallet to inspect its cashflow summary and activity.
          </p>
        </div>

        <div className="inline-actions">
          {!isLoadingAccounts && !accountsError && (
            <div style={{ textAlign: "right", marginRight: "var(--space-2)" }}>
              <div className="field-hint">Liquid Cash ({currencyCode})</div>
              <div
                className={
                  liquidBalanceMinor < 0
                    ? "money-nowrap money-negative"
                    : "money-nowrap"
                }
                style={{ fontWeight: 700, fontSize: "var(--text-section)" }}
              >
                {formatMinorToCurrency(liquidBalanceMinor, currencyCode)}
              </div>
            </div>
          )}
          <Link to="/settings#wallet-management" className="btn btn-primary">
            + Add Wallet
          </Link>
        </div>
      </header>

      {isLoadingAccounts && (
        <section className="surface">
          <p className="text-secondary" role="status" aria-live="polite">
            Loading wallets…
          </p>
        </section>
      )}

      {!isLoadingAccounts && accountsError && (
        <div className="banner banner-error" role="alert">
          <p>{accountsError}</p>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            style={{ marginTop: "var(--space-3)" }}
            onClick={() => void loadAccounts()}
          >
            Retry
          </button>
        </div>
      )}

      {!isLoadingAccounts && !accountsError && accounts.length === 0 && (
        <div className="empty-state">
          <div className="empty-state-title">No wallets configured yet</div>
          <p className="empty-state-body">
            Create your first checking, savings, cash, or credit wallet in{" "}
            <Link to="/settings#wallet-management">Settings</Link> to track
            balances and inspect per-account cashflow.
          </p>
        </div>
      )}

      {!isLoadingAccounts && !accountsError && accounts.length > 0 && (
        <div className="section-stack">
          {/* 1. Master Wallet Selector */}
          <section aria-labelledby="wallet-selector-heading">
            <div
              className="section-header-row"
              style={{ marginBottom: "var(--space-3)" }}
            >
              <h2 id="wallet-selector-heading">Your Wallets</h2>
              <span className="field-hint">
                Tap a wallet to inspect its ledger
              </span>
            </div>

            <div
              className="wallet-selector-strip"
              role="tablist"
              aria-label="Select account to inspect"
            >
              {accounts.map((acc) => {
                const isSelected = acc.id === selectedAccountId;
                return (
                  <button
                    key={acc.id}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    className={
                      isSelected
                        ? "wallet-selector-card is-selected"
                        : "wallet-selector-card"
                    }
                    onClick={() => setSelectedAccountId(acc.id)}
                  >
                    <div className="wallet-card-top">
                      <div style={{ minWidth: 0 }}>
                        <div className="wallet-card-name">{acc.name}</div>
                        <div className="wallet-card-type">
                          {formatAccountType(acc.type)}
                        </div>
                      </div>
                      <span
                        className={
                          acc.is_liquid ? "badge badge-essential" : "badge"
                        }
                      >
                        {acc.is_liquid ? "Liquid" : "Non-liquid"}
                      </span>
                    </div>
                    <div
                      className={
                        acc.current_balance_minor < 0
                          ? "wallet-card-balance money-nowrap money-negative"
                          : "wallet-card-balance money-nowrap"
                      }
                    >
                      {formatMinorToCurrency(
                        acc.current_balance_minor,
                        currencyCode,
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* 2. Detail Workspace for Selected Account */}
          {selectedAccount && (
            <section
              className="surface"
              aria-labelledby="selected-account-heading"
            >
              {/* Selected Account Header & Inline Edit */}
              <div className="section-header-row">
                <div>
                  <div className="inline-actions">
                    <h2 id="selected-account-heading">
                      {selectedAccount.name}
                    </h2>
                    <span
                      className={
                        selectedAccount.is_liquid
                          ? "badge badge-essential"
                          : "badge"
                      }
                    >
                      {selectedAccount.is_liquid ? "Liquid" : "Non-liquid"}
                    </span>
                  </div>
                  <p className="page-subtitle">
                    {formatAccountType(selectedAccount.type)} · Opening balance{" "}
                    <span className="tabular-nums">
                      {formatMinorToCurrency(
                        selectedAccount.opening_balance_minor,
                        currencyCode,
                      )}
                    </span>
                  </p>
                </div>

                <div className="inline-actions">
                  <div style={{ textAlign: "right" }}>
                    <div className="field-hint">Current Balance</div>
                    <div
                      className={
                        selectedAccount.current_balance_minor < 0
                          ? "money-balance money-nowrap money-negative"
                          : "money-balance money-nowrap"
                      }
                    >
                      {formatMinorToCurrency(
                        selectedAccount.current_balance_minor,
                        currencyCode,
                      )}
                    </div>
                  </div>
                  {!isEditing && (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => startEditing(selectedAccount)}
                    >
                      Edit
                    </button>
                  )}
                </div>
              </div>

              {isEditing && (
                <div
                  className="filter-drawer"
                  style={{ marginBottom: "var(--space-5)" }}
                >
                  {editError && (
                    <div
                      className="banner banner-error"
                      role="alert"
                      style={{ marginBottom: "var(--space-3)" }}
                    >
                      {editError}
                    </div>
                  )}
                  <div className="form-grid">
                    <div className="field">
                      <label
                        htmlFor="edit-account-name"
                        className="field-label"
                      >
                        Account name
                      </label>
                      <input
                        id="edit-account-name"
                        type="text"
                        className="field-input"
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        disabled={isSavingEdit}
                      />
                    </div>
                    <div className="field" style={{ justifyContent: "center" }}>
                      <label className="inline-actions">
                        <input
                          type="checkbox"
                          checked={editIsLiquid}
                          onChange={(e) => setEditIsLiquid(e.target.checked)}
                          disabled={isSavingEdit}
                        />
                        <span>Include in Available Liquid Balance</span>
                      </label>
                    </div>
                  </div>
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
                      disabled={isSavingEdit}
                      onClick={() => setIsEditing(false)}
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={isSavingEdit}
                      onClick={() => void handleSaveEdit()}
                    >
                      {isSavingEdit ? "Saving…" : "Save changes"}
                    </button>
                  </div>
                </div>
              )}

              {/* 3-Stat Account Cashflow Strip */}
              <div
                className="metric-strip"
                style={{ marginBottom: "var(--space-5)" }}
              >
                <div className="metric-cell">
                  <div className="metric-cell-label">Inflows (Went In)</div>
                  <div className="metric-cell-value money-nowrap money-positive">
                    {formatMinorToCurrency(
                      cashflowSummary.inflows,
                      currencyCode,
                      { showPlusSign: true },
                    )}
                  </div>
                </div>

                <div className="metric-cell">
                  <div className="metric-cell-label">Outflows (Spent)</div>
                  <div className="metric-cell-value money-nowrap money-negative">
                    {formatMinorToCurrency(
                      -cashflowSummary.outflows,
                      currencyCode,
                    )}
                  </div>
                </div>

                <div className="metric-cell">
                  <div className="metric-cell-label">Net Activity</div>
                  <div
                    className={
                      cashflowSummary.net < 0n
                        ? "metric-cell-value money-nowrap money-negative"
                        : "metric-cell-value money-nowrap money-positive"
                    }
                  >
                    {formatMinorToCurrency(cashflowSummary.net, currencyCode, {
                      showPlusSign: true,
                    })}
                  </div>
                </div>
              </div>

              {/* Compact Account Ledger Filter Toolbar */}
              <div className="toolbar-row">
                <div className="toolbar-search">
                  <label htmlFor="account-tx-search" className="sr-only">
                    Search merchant or category
                  </label>
                  <input
                    id="account-tx-search"
                    type="search"
                    className="field-input"
                    placeholder="Search merchant or category…"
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
                      <label htmlFor="acc-filter-type" className="field-label">
                        Type
                      </label>
                      <select
                        id="acc-filter-type"
                        className="field-select"
                        value={filterType}
                        onChange={(e) =>
                          setFilterType(e.target.value as TransactionType | "")
                        }
                      >
                        <option value="">All types</option>
                        <option value="INCOME">Income</option>
                        <option value="EXPENSE">Expense</option>
                        <option value="TRANSFER_IN">Transfer In</option>
                        <option value="TRANSFER_OUT">Transfer Out</option>
                      </select>
                    </div>

                    <div className="field">
                      <label htmlFor="acc-filter-cat" className="field-label">
                        Category
                      </label>
                      <select
                        id="acc-filter-cat"
                        className="field-select"
                        value={filterCategoryId}
                        onChange={(e) => setFilterCategoryId(e.target.value)}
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
                      <label htmlFor="acc-filter-from" className="field-label">
                        From date
                      </label>
                      <input
                        id="acc-filter-from"
                        type="date"
                        className="field-input tabular-nums"
                        value={filterFrom}
                        onChange={(e) => setFilterFrom(e.target.value)}
                      />
                    </div>

                    <div className="field">
                      <label htmlFor="acc-filter-to" className="field-label">
                        To date
                      </label>
                      <input
                        id="acc-filter-to"
                        type="date"
                        className="field-input tabular-nums"
                        value={filterTo}
                        onChange={(e) => setFilterTo(e.target.value)}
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
                        onClick={clearAllFilters}
                      >
                        Clear filters
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* Removable Active Filter Chips */}
              {activeFilterCount > 0 && (
                <div className="filter-chip-row" aria-label="Active filters">
                  {filterType && (
                    <button
                      type="button"
                      className="filter-chip"
                      onClick={() => setFilterType("")}
                    >
                      Type: {formatTransactionType(filterType)} ×
                    </button>
                  )}
                  {filterCategoryId && (
                    <button
                      type="button"
                      className="filter-chip"
                      onClick={() => setFilterCategoryId("")}
                    >
                      Category:{" "}
                      {categoryNameById.get(filterCategoryId) ?? "Selected"} ×
                    </button>
                  )}
                  {filterFrom && (
                    <button
                      type="button"
                      className="filter-chip"
                      onClick={() => setFilterFrom("")}
                    >
                      From: {filterFrom} ×
                    </button>
                  )}
                  {filterTo && (
                    <button
                      type="button"
                      className="filter-chip"
                      onClick={() => setFilterTo("")}
                    >
                      To: {filterTo} ×
                    </button>
                  )}
                </div>
              )}

              {/* Account-Scoped Ledger */}
              {isLoadingTx ? (
                <p className="text-secondary" role="status" aria-live="polite">
                  Loading activity for {selectedAccount.name}…
                </p>
              ) : txError ? (
                <div className="banner banner-error" role="alert">
                  {txError}
                </div>
              ) : visibleTransactions.length === 0 ? (
                <div className="empty-state">
                  <div className="empty-state-title">
                    No matching transactions
                  </div>
                  <p className="empty-state-body">
                    {activeFilterCount > 0 || searchQuery.trim()
                      ? "Try clearing one or more filters to view all activity in this wallet."
                      : `No transactions have been recorded in ${selectedAccount.name} yet.`}
                  </p>
                </div>
              ) : (
                <>
                  {/* Desktop Table */}
                  <div className="desktop-only">
                    <table className="ledger-table">
                      <thead>
                        <tr>
                          <th scope="col">Date</th>
                          <th scope="col">Merchant</th>
                          <th scope="col">Category &amp; Type</th>
                          <th scope="col" className="col-num">
                            Amount ({currencyCode})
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
                                  <span>
                                    {tx.category_name ?? "Uncategorized"}
                                  </span>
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
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Dedicated Mobile Card List */}
                  <div className="mobile-only card-list">
                    {visibleTransactions.map((tx) => {
                      const inflow = isInflowType(tx.type);
                      const signedMinor = inflow
                        ? tx.amount_minor
                        : -tx.amount_minor;
                      return (
                        <article key={tx.id} className="data-card">
                          <div className="data-card-top">
                            <div className="data-card-title">
                              {tx.merchant_raw}
                            </div>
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
                          </div>
                          <div className="data-card-meta">
                            <span className="tabular-nums">
                              {tx.occurred_on}
                            </span>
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
                            <span>{tx.category_name ?? "Uncategorized"}</span>
                          </div>
                        </article>
                      );
                    })}
                  </div>

                  <p
                    className="field-hint"
                    style={{ marginTop: "var(--space-3)" }}
                  >
                    Showing {visibleTransactions.length} of {totalCount} entries
                    for {selectedAccount.name}. Manage full ledger entries in{" "}
                    <Link to="/transactions">Transactions</Link>.
                  </p>
                </>
              )}
            </section>
          )}
        </div>
      )}
    </div>
  );
}
