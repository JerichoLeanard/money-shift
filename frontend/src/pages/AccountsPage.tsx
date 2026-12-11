import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { Link, useSearchParams } from "react-router-dom";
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
import {
  formatMinorToCurrency,
  parseMajorToMinor,
  toBigIntMinor,
} from "../utils/money";

type ScopeFilter = "ALL" | "LIQUID" | "CREDIT";
type CategoryFilter = "ALL" | AccountType;
type WalletViewMode = "CARD" | "LIST";
type PeriodTab = "PREVIOUS_MONTHS" | "LAST_MONTH" | "THIS_MONTH" | "ALL_TIME";

const ACCOUNT_TYPE_ORDER: AccountType[] = [
  "CHECKING",
  "SAVINGS",
  "CASH",
  "CREDIT",
];

function getTodayIsoDate(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

function getPeriodRange(period: PeriodTab): { from?: string; to?: string } {
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth(); // 0-indexed

  const fmt = (year: number, monthIdx: number, day: number) =>
    `${year}-${String(monthIdx + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;

  if (period === "THIS_MONTH") {
    const lastDay = new Date(y, m + 1, 0).getDate();
    return { from: fmt(y, m, 1), to: fmt(y, m, lastDay) };
  }
  if (period === "LAST_MONTH") {
    const prev = new Date(y, m - 1, 1);
    const lastDay = new Date(
      prev.getFullYear(),
      prev.getMonth() + 1,
      0,
    ).getDate();
    return {
      from: fmt(prev.getFullYear(), prev.getMonth(), 1),
      to: fmt(prev.getFullYear(), prev.getMonth(), lastDay),
    };
  }
  if (period === "PREVIOUS_MONTHS") {
    const endPrev = new Date(y, m - 1, 0); // last day of 2 months ago
    return {
      to: fmt(endPrev.getFullYear(), endPrev.getMonth(), endPrev.getDate()),
    };
  }
  return {};
}

function formatAccountType(type: AccountType): string {
  switch (type) {
    case "CHECKING":
      return "Checking";
    case "SAVINGS":
      return "Savings";
    case "CASH":
      return "Cash";
    case "CREDIT":
      return "Credit Cards";
  }
}

function getPhysicalCardClass(type: AccountType): string {
  switch (type) {
    case "CHECKING":
      return "physical-card physical-card-checking";
    case "SAVINGS":
      return "physical-card physical-card-savings";
    case "CASH":
      return "physical-card physical-card-cash";
    case "CREDIT":
      return "physical-card physical-card-credit";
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

function parseDateParts(isoDate: string): {
  day: string;
  weekday: string;
  monthYear: string;
} {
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

function buildLast7DaysActivity(transactions: TransactionDto[]) {
  const dayLetters = ["S", "M", "T", "W", "T", "F", "S"];
  const today = new Date();
  const days: {
    iso: string;
    letter: string;
    isToday: boolean;
    volumeMinor: bigint;
  }[] = [];

  for (let i = 6; i >= 0; i -= 1) {
    const d = new Date(
      today.getFullYear(),
      today.getMonth(),
      today.getDate() - i,
    );
    const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    days.push({
      iso,
      letter: dayLetters[d.getDay()],
      isToday: i === 0,
      volumeMinor: 0n,
    });
  }

  const byIso = new Map(days.map((d) => [d.iso, d]));
  for (const tx of transactions) {
    const bucket = byIso.get(tx.occurred_on);
    if (bucket) {
      bucket.volumeMinor += toBigIntMinor(Math.abs(tx.amount_minor));
    }
  }

  let maxVol = 0n;
  for (const d of days) {
    if (d.volumeMinor > maxVol) maxVol = d.volumeMinor;
  }

  return days.map((d) => ({
    ...d,
    heightPct:
      maxVol > 0n
        ? Math.max(14, Number((d.volumeMinor * 100n) / maxVol))
        : d.isToday
          ? 24
          : 12,
  }));
}

export function AccountsPage() {
  const { user } = useAuth();
  const currencyCode = user?.currency_code ?? "PHP";
  const [searchParams, setSearchParams] = useSearchParams();
  const selectedAccountId = searchParams.get("accountId");

  // Accounts & reference data
  const [accounts, setAccounts] = useState<AccountDto[]>([]);
  const [categories, setCategories] = useState<CategoryDto[]>([]);
  const [overviewTransactions, setOverviewTransactions] = useState<
    TransactionDto[]
  >([]);
  const [isLoadingAccounts, setIsLoadingAccounts] = useState(true);
  const [accountsError, setAccountsError] = useState<string | null>(null);

  // Overview state controls
  const [scopeFilter, setScopeFilter] = useState<ScopeFilter>("ALL");
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>("ALL");
  const [walletView, setWalletView] = useState<WalletViewMode>("CARD");
  const [collapsedGroups, setCollapsedGroups] = useState<
    Record<string, boolean>
  >({});

  // Detail View state controls
  const [periodTab, setPeriodTab] = useState<PeriodTab>("THIS_MONTH");
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [filterDrawerOpen, setFilterDrawerOpen] = useState(false);
  const [filterType, setFilterType] = useState<TransactionType | "">("");
  const [filterCategoryId, setFilterCategoryId] = useState("");

  // Detail View transactions
  const [accountTransactions, setAccountTransactions] = useState<
    TransactionDto[]
  >([]);
  const [isLoadingTx, setIsLoadingTx] = useState(false);
  const [txError, setTxError] = useState<string | null>(null);

  // Inline edit account panel
  const [isEditing, setIsEditing] = useState(false);
  const [editName, setEditName] = useState("");
  const [editIsLiquid, setEditIsLiquid] = useState(true);
  const [editError, setEditError] = useState<string | null>(null);
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  // Contextual "+ Add transaction" modal scoped to selected account
  const [addTxModalOpen, setAddTxModalOpen] = useState(false);
  const addTxDialogRef = useRef<HTMLDialogElement | null>(null);
  const [txType, setTxType] = useState<"EXPENSE" | "INCOME">("EXPENSE");
  const [txAmountInput, setTxAmountInput] = useState("");
  const [txMerchant, setTxMerchant] = useState("");
  const [txDate, setTxDate] = useState(getTodayIsoDate);
  const [txCategoryId, setTxCategoryId] = useState("");
  const [txFormError, setTxFormError] = useState<string | null>(null);
  const [isCreatingTx, setIsCreatingTx] = useState(false);

  const loadAccounts = useCallback(async () => {
    setIsLoadingAccounts(true);
    setAccountsError(null);
    try {
      const [accRes, catRes, recentRes] = await Promise.all([
        accountsApi.list(),
        categoriesApi.listCategories(),
        transactionsApi.list({ page: 1, limit: 50 }),
      ]);
      setAccounts(accRes.accounts);
      setCategories(catRes.categories);
      setOverviewTransactions(recentRes.transactions);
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
  }, [loadAccounts]);

  const selectedAccount = useMemo(
    () => accounts.find((a) => a.id === selectedAccountId) ?? null,
    [accounts, selectedAccountId],
  );

  // Reset detail sub-panels when switching accounts
  useEffect(() => {
    setIsEditing(false);
    setEditError(null);
    setSearchOpen(false);
    setSearchQuery("");
  }, [selectedAccountId]);

  const loadAccountTransactions = useCallback(async () => {
    if (!selectedAccountId) {
      setAccountTransactions([]);
      return;
    }

    setIsLoadingTx(true);
    setTxError(null);
    const range = getPeriodRange(periodTab);
    try {
      const res = await transactionsApi.list({
        accountId: selectedAccountId,
        type: filterType || undefined,
        categoryId: filterCategoryId || undefined,
        from: range.from,
        to: range.to,
        page: 1,
        limit: 100,
      });
      setAccountTransactions(res.transactions);
    } catch (err: unknown) {
      setTxError(
        err instanceof ApiClientError
          ? err.message
          : "Unable to load account transactions.",
      );
    } finally {
      setIsLoadingTx(false);
    }
  }, [selectedAccountId, periodTab, filterType, filterCategoryId]);

  useEffect(() => {
    void loadAccountTransactions();
  }, [loadAccountTransactions]);

  // Wire global floating + FAB when in Account Detail View
  useEffect(() => {
    if (!selectedAccount) return;
    const onFab = (event: Event) => {
      event.preventDefault();
      setAddTxModalOpen(true);
    };
    window.addEventListener("money-shift:fab", onFab);
    return () => window.removeEventListener("money-shift:fab", onFab);
  }, [selectedAccount]);

  useEffect(() => {
    const dialog = addTxDialogRef.current;
    if (!dialog) return;
    if (addTxModalOpen) {
      setTxFormError(null);
      setTxDate(getTodayIsoDate());
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [addTxModalOpen]);

  // Overview computations
  const scopedAccounts = useMemo(() => {
    if (scopeFilter === "LIQUID") return accounts.filter((a) => a.is_liquid);
    if (scopeFilter === "CREDIT")
      return accounts.filter((a) => a.type === "CREDIT");
    return accounts;
  }, [accounts, scopeFilter]);

  const heroMetric = useMemo(() => {
    let total = 0n;
    for (const acc of scopedAccounts) {
      total += toBigIntMinor(acc.current_balance_minor);
    }
    const label =
      scopeFilter === "LIQUID"
        ? "ASSETS / LIQUID"
        : scopeFilter === "CREDIT"
          ? "LIABILITIES / CREDIT"
          : "TOTAL BALANCE";
    return {
      total,
      label,
      caption: `Across ${scopedAccounts.length} active wallet(s).`,
    };
  }, [scopedAccounts, scopeFilter]);

  const groupedAccounts = useMemo(() => {
    const filtered =
      categoryFilter === "ALL"
        ? scopedAccounts
        : scopedAccounts.filter((a) => a.type === categoryFilter);

    const groups: {
      type: AccountType;
      title: string;
      accounts: AccountDto[];
      subtotal: bigint;
    }[] = [];

    for (const type of ACCOUNT_TYPE_ORDER) {
      const list = filtered.filter((a) => a.type === type);
      if (list.length === 0) continue;
      let subtotal = 0n;
      for (const acc of list)
        subtotal += toBigIntMinor(acc.current_balance_minor);
      groups.push({
        type,
        title: formatAccountType(type),
        accounts: list,
        subtotal,
      });
    }
    return groups;
  }, [scopedAccounts, categoryFilter]);

  const last7Days = useMemo(
    () => buildLast7DaysActivity(overviewTransactions),
    [overviewTransactions],
  );

  // Detail View computations
  const visibleAccountTx = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return accountTransactions;
    return accountTransactions.filter(
      (tx) =>
        tx.merchant_raw.toLowerCase().includes(q) ||
        (tx.category_name ?? "").toLowerCase().includes(q),
    );
  }, [accountTransactions, searchQuery]);

  const periodSummary = useMemo(() => {
    let inflows = 0n;
    let outflows = 0n;
    for (const tx of visibleAccountTx) {
      const amt = toBigIntMinor(tx.amount_minor);
      if (isInflowType(tx.type)) inflows += amt;
      else outflows += amt;
    }
    return { inflows, outflows, net: inflows - outflows };
  }, [visibleAccountTx]);

  // Group visible transactions chronologically by date
  const dailyGroups = useMemo(() => {
    const map = new Map<
      string,
      { isoDate: string; transactions: TransactionDto[]; dailyNet: bigint }
    >();

    for (const tx of visibleAccountTx) {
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
  }, [visibleAccountTx]);

  const compatibleCategories = useMemo(
    () => categories.filter((c) => c.kind === txType),
    [categories, txType],
  );

  function selectAccount(id: string | null) {
    if (id) {
      setSearchParams({ accountId: id });
    } else {
      setSearchParams({});
    }
  }

  function startEditing(account: AccountDto) {
    setEditName(account.name);
    setEditIsLiquid(account.is_liquid);
    setEditError(null);
    setIsEditing((prev) => !prev);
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

  async function handleCreateScopedTx(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedAccount) return;
    setTxFormError(null);

    const parsed = parseMajorToMinor(txAmountInput, {
      allowNegative: false,
      allowZero: false,
    });
    if (!parsed.ok) {
      setTxFormError(parsed.error);
      return;
    }

    const trimmedMerchant = txMerchant.trim();
    if (!trimmedMerchant) {
      setTxFormError("Merchant or description is required.");
      return;
    }

    setIsCreatingTx(true);
    try {
      await transactionsApi.create({
        accountId: selectedAccount.id,
        categoryId: txCategoryId || null,
        type: txType,
        amountMinor: parsed.minor,
        merchantRaw: trimmedMerchant,
        occurredOn: txDate,
      });
      setTxAmountInput("");
      setTxMerchant("");
      setTxCategoryId("");
      setAddTxModalOpen(false);
      await Promise.all([loadAccounts(), loadAccountTransactions()]);
    } catch (err: unknown) {
      setTxFormError(
        err instanceof ApiClientError
          ? err.message
          : "Unable to record transaction right now.",
      );
    } finally {
      setIsCreatingTx(false);
    }
  }

  // =========================================================================
  // STATE B: EXCLUSIVE ACCOUNT DETAIL VIEW
  // =========================================================================
  if (selectedAccount) {
    return (
      <div>
        {/* 1. Top Navigation & Account Switcher */}
        <div className="detail-topbar">
          <button
            type="button"
            className="icon-circle-btn"
            aria-label="Back to all accounts"
            onClick={() => selectAccount(null)}
          >
            ←
          </button>

          <div className="account-switcher-pill">
            <label htmlFor="detail-account-switcher" className="sr-only">
              Switch account
            </label>
            <select
              id="detail-account-switcher"
              className="account-switcher-select"
              value={selectedAccount.id}
              onChange={(e) => selectAccount(e.target.value)}
            >
              {accounts.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {acc.name}
                </option>
              ))}
            </select>
            <span className="account-switcher-chevron" aria-hidden="true">
              ⇅
            </span>
          </div>

          <div className="dual-pill-actions">
            <button
              type="button"
              className="dual-pill-btn"
              aria-label="Search account transactions"
              aria-expanded={searchOpen}
              onClick={() => setSearchOpen((prev) => !prev)}
            >
              ⌕
            </button>
            <button
              type="button"
              className="dual-pill-btn"
              aria-label="Edit account settings"
              aria-expanded={isEditing}
              onClick={() => startEditing(selectedAccount)}
            >
              •••
            </button>
          </div>
        </div>

        {/* Inline Edit Account Panel (toggled from overflow menu) */}
        {isEditing && (
          <div
            className="bento-card"
            style={{ marginBottom: "var(--space-4)" }}
          >
            <div
              className="bento-kicker"
              style={{ marginBottom: "var(--space-2)" }}
            >
              EDIT ACCOUNT
            </div>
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
                <label htmlFor="edit-acc-name" className="field-label">
                  Account name
                </label>
                <input
                  id="edit-acc-name"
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
                  <span>Include in Liquid Balance</span>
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
                {isSavingEdit ? "Saving…" : "Save"}
              </button>
            </div>
          </div>
        )}

        {/* Inline Search Bar (toggled from search icon) */}
        {searchOpen && (
          <div style={{ marginBottom: "var(--space-4)" }}>
            <label htmlFor="detail-tx-search" className="sr-only">
              Search merchant or category
            </label>
            <input
              id="detail-tx-search"
              type="search"
              className="field-input"
              placeholder="Search merchant or category…"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              autoFocus
            />
          </div>
        )}

        {/* 2. Centered Balance Header */}
        <div className="centered-balance-header">
          <div className="bento-kicker">
            BALANCE · {formatAccountType(selectedAccount.type)}
          </div>
          <div
            className={
              selectedAccount.current_balance_minor < 0
                ? "bento-hero-value money-negative"
                : "bento-hero-value"
            }
          >
            {formatMinorToCurrency(
              selectedAccount.current_balance_minor,
              currencyCode,
            )}
          </div>
        </div>

        <div className="section-stack">
          {/* 3. Horizontally Scrollable Uppercase Time-Period Strip */}
          <div
            className="pill-strip"
            role="tablist"
            aria-label="Account time period"
            style={{ justifyContent: "center" }}
          >
            {(
              [
                ["PREVIOUS_MONTHS", "PREVIOUS MONTHS"],
                ["LAST_MONTH", "LAST MONTH"],
                ["THIS_MONTH", "THIS MONTH"],
                ["ALL_TIME", "ALL TIME"],
              ] as [PeriodTab, string][]
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                role="tab"
                className="pill-btn pill-btn-period"
                aria-selected={periodTab === key}
                onClick={() => setPeriodTab(key)}
              >
                {label}
              </button>
            ))}
          </div>

          {/* 4. Period Summary Bento Card */}
          <section className="bento-card" aria-label="Period summary">
            <div className="period-summary-rows">
              <div className="period-summary-row">
                <span className="text-secondary">Inflows</span>
                <span
                  className="money-nowrap money-positive"
                  style={{ fontWeight: 600 }}
                >
                  {formatMinorToCurrency(periodSummary.inflows, currencyCode, {
                    showPlusSign: true,
                  })}
                </span>
              </div>
              <div className="period-summary-row">
                <span className="text-secondary">Outflows</span>
                <span
                  className="money-nowrap money-negative"
                  style={{ fontWeight: 600 }}
                >
                  {formatMinorToCurrency(-periodSummary.outflows, currencyCode)}
                </span>
              </div>
              <div className="period-summary-divider" />
              <div className="period-summary-row">
                <strong>Net change</strong>
                <strong
                  className={
                    periodSummary.net < 0n
                      ? "money-nowrap money-negative"
                      : "money-nowrap money-positive"
                  }
                >
                  {formatMinorToCurrency(periodSummary.net, currencyCode, {
                    showPlusSign: true,
                  })}
                </strong>
              </div>
            </div>

            <div className="period-summary-actions">
              <Link to="/analytics" className="period-action-btn">
                See reports
              </Link>
              <button
                type="button"
                className="period-action-btn"
                aria-expanded={filterDrawerOpen}
                onClick={() => setFilterDrawerOpen((prev) => !prev)}
              >
                Filter
                {(filterType || filterCategoryId) && (
                  <span className="count-pill">
                    {(filterType ? 1 : 0) + (filterCategoryId ? 1 : 0)}
                  </span>
                )}
              </button>
            </div>

            {filterDrawerOpen && (
              <div
                className="filter-drawer"
                style={{ marginTop: "var(--space-3)", marginBottom: 0 }}
              >
                <div className="form-grid">
                  <div className="field">
                    <label htmlFor="detail-filter-type" className="field-label">
                      Type
                    </label>
                    <select
                      id="detail-filter-type"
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
                    <label htmlFor="detail-filter-cat" className="field-label">
                      Category
                    </label>
                    <select
                      id="detail-filter-cat"
                      className="field-select"
                      value={filterCategoryId}
                      onChange={(e) => setFilterCategoryId(e.target.value)}
                    >
                      <option value="">All categories</option>
                      {categories.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>
            )}
          </section>

          {/* 5. Chronological Daily Transaction Cards */}
          {isLoadingTx ? (
            <div className="bento-card">
              <p className="text-secondary" role="status" aria-live="polite">
                Loading transactions…
              </p>
            </div>
          ) : txError ? (
            <div className="banner banner-error" role="alert">
              {txError}
            </div>
          ) : dailyGroups.length === 0 ? (
            <div className="empty-state">
              <div className="empty-state-title">No transactions in period</div>
              <p className="empty-state-body">
                Switch the period tab above or tap{" "}
                <strong>+ Add transaction</strong> to record activity in{" "}
                {selectedAccount.name}.
              </p>
            </div>
          ) : (
            <div className="card-list">
              {dailyGroups.map((group) => {
                const dateParts = parseDateParts(group.isoDate);
                return (
                  <article key={group.isoDate} className="daily-tx-card">
                    <div className="daily-tx-header">
                      <div className="daily-tx-date-group">
                        <span className="daily-tx-day">{dateParts.day}</span>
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
                        {formatMinorToCurrency(group.dailyNet, currencyCode, {
                          showPlusSign: true,
                        })}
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
                                  <span>
                                    {tx.category_name ??
                                      formatTransactionType(tx.type)}
                                  </span>
                                </div>
                              </div>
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
                        );
                      })}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>

        {/* 6. Contextual Pill FAB */}
        <button
          type="button"
          className="pill-fab"
          onClick={() => setAddTxModalOpen(true)}
        >
          + Add transaction
        </button>

        {/* Scoped Add Transaction Modal */}
        <dialog
          ref={addTxDialogRef}
          className="ledger-dialog"
          style={{ width: "min(480px, calc(100vw - 32px))" }}
          onClose={() => setAddTxModalOpen(false)}
          aria-labelledby="scoped-tx-modal-title"
        >
          <div className="dialog-body">
            <div className="modal-header">
              <div>
                <h2 id="scoped-tx-modal-title">Add Transaction</h2>
                <p className="field-hint">Wallet: {selectedAccount.name}</p>
              </div>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setAddTxModalOpen(false)}
                disabled={isCreatingTx}
              >
                Close
              </button>
            </div>

            {txFormError && (
              <div
                className="banner banner-error"
                role="alert"
                style={{ marginBottom: "var(--space-4)" }}
              >
                {txFormError}
              </div>
            )}

            <form
              className="form-stack"
              onSubmit={handleCreateScopedTx}
              noValidate
            >
              <div className="form-grid">
                <div className="field">
                  <label htmlFor="scoped-tx-type" className="field-label">
                    Type
                  </label>
                  <select
                    id="scoped-tx-type"
                    className="field-select"
                    value={txType}
                    onChange={(e) => {
                      setTxType(e.target.value as "EXPENSE" | "INCOME");
                      setTxCategoryId("");
                    }}
                    disabled={isCreatingTx}
                  >
                    <option value="EXPENSE">Expense</option>
                    <option value="INCOME">Income</option>
                  </select>
                </div>

                <div className="field">
                  <label htmlFor="scoped-tx-amount" className="field-label">
                    Amount ({currencyCode})
                  </label>
                  <input
                    id="scoped-tx-amount"
                    type="text"
                    inputMode="decimal"
                    className="field-input tabular-nums"
                    placeholder="0.00"
                    value={txAmountInput}
                    onChange={(e) => setTxAmountInput(e.target.value)}
                    disabled={isCreatingTx}
                    required
                  />
                </div>
              </div>

              <div className="field">
                <label htmlFor="scoped-tx-merchant" className="field-label">
                  Merchant / Description
                </label>
                <input
                  id="scoped-tx-merchant"
                  type="text"
                  className="field-input"
                  placeholder="e.g., GrabFood, Salary"
                  value={txMerchant}
                  onChange={(e) => setTxMerchant(e.target.value)}
                  disabled={isCreatingTx}
                  required
                />
              </div>

              <div className="form-grid">
                <div className="field">
                  <label htmlFor="scoped-tx-date" className="field-label">
                    Date
                  </label>
                  <input
                    id="scoped-tx-date"
                    type="date"
                    className="field-input tabular-nums"
                    value={txDate}
                    onChange={(e) => setTxDate(e.target.value)}
                    disabled={isCreatingTx}
                    required
                  />
                </div>

                <div className="field">
                  <label htmlFor="scoped-tx-cat" className="field-label">
                    Category (optional)
                  </label>
                  <select
                    id="scoped-tx-cat"
                    className="field-select"
                    value={txCategoryId}
                    onChange={(e) => setTxCategoryId(e.target.value)}
                    disabled={isCreatingTx}
                  >
                    <option value="">Auto-categorize</option>
                    {compatibleCategories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="dialog-actions">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setAddTxModalOpen(false)}
                  disabled={isCreatingTx}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={isCreatingTx}
                >
                  {isCreatingTx ? "Saving…" : "Save transaction"}
                </button>
              </div>
            </form>
          </div>
        </dialog>
      </div>
    );
  }

  // =========================================================================
  // STATE A: ACCOUNTS OVERVIEW (BENTO GRID)
  // =========================================================================
  return (
    <div>
      <header className="page-header">
        <div>
          <h1>Accounts</h1>
          <p className="page-subtitle">
            Select any wallet to open its dedicated ledger and period summary.
          </p>
        </div>

        <Link to="/settings#wallet-management" className="btn btn-primary">
          + Add Wallet
        </Link>
      </header>

      {isLoadingAccounts && (
        <div className="bento-card">
          <p className="text-secondary" role="status" aria-live="polite">
            Loading wallets…
          </p>
        </div>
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
            Create your first wallet in{" "}
            <Link to="/settings#wallet-management">Settings</Link> to track
            balances and inspect per-account activity.
          </p>
        </div>
      )}

      {!isLoadingAccounts && !accountsError && accounts.length > 0 && (
        <div className="section-stack">
          {/* Hero Metric Card */}
          <section className="bento-hero bento-hero-teal">
            <div className="bento-kicker">{heroMetric.label}</div>
            <div
              className={
                heroMetric.total < 0n
                  ? "bento-hero-value money-negative"
                  : "bento-hero-value"
              }
            >
              {formatMinorToCurrency(heroMetric.total, currencyCode)}
            </div>
            <p className="bento-hero-caption">{heroMetric.caption}</p>
          </section>

          {/* 3-Pill Scope Filter */}
          <div className="pill-strip" role="group" aria-label="Account scope">
            <button
              type="button"
              className="pill-btn"
              aria-pressed={scopeFilter === "ALL"}
              onClick={() => setScopeFilter("ALL")}
            >
              All
            </button>
            <button
              type="button"
              className="pill-btn"
              aria-pressed={scopeFilter === "LIQUID"}
              onClick={() => setScopeFilter("LIQUID")}
            >
              Assets / Liquid
            </button>
            <button
              type="button"
              className="pill-btn"
              aria-pressed={scopeFilter === "CREDIT"}
              onClick={() => setScopeFilter("CREDIT")}
            >
              Liabilities / Credit
            </button>
          </div>

          {/* Asymmetric 60/40 Insights Row */}
          <section className="bento-asymmetric">
            <article className="bento-card">
              <div
                className="inline-actions"
                style={{ justifyContent: "space-between" }}
              >
                <span className="bento-kicker">WALLET COVERAGE</span>
                <Link
                  to="/transactions"
                  style={{ fontSize: "var(--text-caption)", fontWeight: 700 }}
                >
                  Full ledger ›
                </Link>
              </div>
              <p
                style={{
                  marginTop: "var(--space-3)",
                  fontSize: "var(--text-body)",
                  color: "var(--ink-secondary)",
                }}
              >
                You have{" "}
                <strong>{accounts.filter((a) => a.is_liquid).length}</strong>{" "}
                liquid wallets and{" "}
                <strong>{accounts.filter((a) => !a.is_liquid).length}</strong>{" "}
                non-liquid accounts. Tap any card below to inspect its{" "}
                <strong>period summary</strong> and{" "}
                <strong>daily activity</strong>.
              </p>
            </article>

            <article className="bento-card">
              <div
                className="inline-actions"
                style={{ justifyContent: "space-between" }}
              >
                <span className="bento-kicker">7-DAY ACTIVITY</span>
                <span className="field-hint">All wallets</span>
              </div>
              <div className="micro-bars">
                {last7Days.map((day) => (
                  <div key={day.iso} className="micro-bar-col">
                    <div className="micro-bar-track">
                      <div
                        className={
                          day.isToday
                            ? "micro-bar-fill is-today"
                            : "micro-bar-fill"
                        }
                        style={{ height: `${day.heightPct}%` }}
                      />
                    </div>
                    <span
                      className={
                        day.isToday
                          ? "micro-bar-label is-today"
                          : "micro-bar-label"
                      }
                    >
                      {day.letter}
                    </span>
                  </div>
                ))}
              </div>
            </article>
          </section>

          {/* Category Chips & Layout Switcher */}
          <div>
            <div
              className="pill-strip"
              role="group"
              aria-label="Wallet category"
            >
              <button
                type="button"
                className="pill-btn"
                aria-pressed={categoryFilter === "ALL"}
                onClick={() => setCategoryFilter("ALL")}
              >
                All
              </button>
              {ACCOUNT_TYPE_ORDER.map((type) => (
                <button
                  key={type}
                  type="button"
                  className="pill-btn"
                  aria-pressed={categoryFilter === type}
                  onClick={() => setCategoryFilter(type)}
                >
                  {formatAccountType(type)}
                </button>
              ))}
            </div>

            <div
              className="inline-actions"
              style={{
                justifyContent: "space-between",
                marginTop: "var(--space-3)",
                marginBottom: "var(--space-3)",
              }}
            >
              <span className="field-hint">
                Tap a wallet to open its Account Detail View.
              </span>
              <div
                className="segmented-toggle"
                role="group"
                aria-label="Account layout"
              >
                <button
                  type="button"
                  className="segmented-btn"
                  aria-pressed={walletView === "CARD"}
                  onClick={() => setWalletView("CARD")}
                >
                  Grid
                </button>
                <button
                  type="button"
                  className="segmented-btn"
                  aria-pressed={walletView === "LIST"}
                  onClick={() => setWalletView("LIST")}
                >
                  List
                </button>
              </div>
            </div>

            {/* Collapsible Categorized Account Grid */}
            <div className="section-stack" style={{ gap: "var(--space-4)" }}>
              {groupedAccounts.map((group) => {
                const isCollapsed = Boolean(collapsedGroups[group.type]);
                return (
                  <div key={group.type}>
                    <button
                      type="button"
                      onClick={() =>
                        setCollapsedGroups((prev) => ({
                          ...prev,
                          [group.type]: !prev[group.type],
                        }))
                      }
                      aria-expanded={!isCollapsed}
                      style={{
                        width: "100%",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        background: "transparent",
                        border: "none",
                        padding: "var(--space-2) 0",
                        cursor: "pointer",
                        color: "var(--ink-primary)",
                      }}
                    >
                      <span
                        style={{
                          fontWeight: 700,
                          fontSize: "var(--text-body)",
                        }}
                      >
                        {isCollapsed ? "▸" : "▾"} {group.title} (
                        {group.accounts.length})
                      </span>
                      <span
                        className={
                          group.subtotal < 0n
                            ? "money-nowrap money-negative"
                            : "money-nowrap"
                        }
                        style={{ fontWeight: 700, fontSize: "var(--text-ui)" }}
                      >
                        {formatMinorToCurrency(group.subtotal, currencyCode)}
                      </span>
                    </button>

                    {!isCollapsed &&
                      (walletView === "CARD" ? (
                        <div className="physical-card-grid">
                          {group.accounts.map((acc) => (
                            <button
                              key={acc.id}
                              type="button"
                              className={getPhysicalCardClass(acc.type)}
                              onClick={() => selectAccount(acc.id)}
                            >
                              <div className="wallet-card-top">
                                <div style={{ minWidth: 0 }}>
                                  <div className="wallet-card-name">
                                    {acc.name}
                                  </div>
                                  <div className="wallet-card-type">
                                    {formatAccountType(acc.type)} •{" "}
                                    {currencyCode} •{" "}
                                    {acc.is_liquid ? "Liquid" : "Non-liquid"}
                                  </div>
                                </div>
                                <span
                                  aria-hidden="true"
                                  style={{
                                    color: "var(--ink-muted)",
                                    fontWeight: 700,
                                  }}
                                >
                                  •••
                                </span>
                              </div>

                              <div>
                                <div className="bento-kicker">BALANCE</div>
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
                              </div>
                            </button>
                          ))}
                        </div>
                      ) : (
                        <div className="card-list">
                          {group.accounts.map((acc) => (
                            <button
                              key={acc.id}
                              type="button"
                              className="data-card"
                              style={{
                                textAlign: "left",
                                width: "100%",
                                cursor: "pointer",
                              }}
                              onClick={() => selectAccount(acc.id)}
                            >
                              <div className="data-card-top">
                                <div>
                                  <div className="data-card-title">
                                    {acc.name}
                                  </div>
                                  <div className="data-card-meta">
                                    <span>{formatAccountType(acc.type)}</span>
                                    <span>•</span>
                                    <span>
                                      {acc.is_liquid ? "Liquid" : "Non-liquid"}
                                    </span>
                                  </div>
                                </div>
                                <div
                                  className={
                                    acc.current_balance_minor < 0
                                      ? "data-card-amount money-negative"
                                      : "data-card-amount"
                                  }
                                >
                                  {formatMinorToCurrency(
                                    acc.current_balance_minor,
                                    currencyCode,
                                  )}
                                </div>
                              </div>
                            </button>
                          ))}
                        </div>
                      ))}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
