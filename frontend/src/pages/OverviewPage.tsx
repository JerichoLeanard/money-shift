import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  accountsApi,
  type AccountDto,
  type AccountType,
  type ListAccountsResponse,
} from "../api/accounts.api";
import { alertsApi, type ListAlertsResponse } from "../api/alerts.api";
import { budgetsApi, type MonthlyAnalyticsResponse } from "../api/budgets.api";
import { ApiClientError } from "../api/client";
import { forecastApi, type ForecastResponse } from "../api/forecast.api";
import {
  transactionsApi,
  type TransactionDto,
  type TransactionType,
} from "../api/transactions.api";
import { AiAdvisorPanel } from "../components/AiAdvisorPanel";
import { QuickExpenseModal } from "../components/QuickExpenseModal";
import { useAuth } from "../context/AuthContext";
import {
  formatMinorToCurrency,
  subtractMinorUnits,
  toBigIntMinor,
} from "../utils/money";

type WalletViewMode = "CARD" | "LIST";
type ScopeFilter = "ALL" | "LIQUID" | "CREDIT";
type CategoryFilter = "ALL" | AccountType;

const WALLET_VIEW_STORAGE_KEY = "money_shift_wallet_view";
const ACCOUNT_TYPE_ORDER: AccountType[] = [
  "CHECKING",
  "SAVINGS",
  "CASH",
  "CREDIT",
];

function getSavedWalletView(): WalletViewMode {
  try {
    const raw = window.localStorage.getItem(WALLET_VIEW_STORAGE_KEY);
    return raw === "LIST" ? "LIST" : "CARD";
  } catch {
    return "CARD";
  }
}

function getCurrentMonthKey(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  return `${year}-${month}`;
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

function unwrapSettled<T>(
  result: PromiseSettledResult<T>,
  fallbackError: string,
): { data: T | null; error: string | null } {
  if (result.status === "fulfilled") {
    return { data: result.value, error: null };
  }

  const message =
    result.reason instanceof ApiClientError
      ? result.reason.message
      : fallbackError;

  return { data: null, error: message };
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
      const absAmt = toBigIntMinor(Math.abs(tx.amount_minor));
      bucket.volumeMinor += absAmt;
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

export function OverviewPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const currencyCode = user?.currency_code ?? "PHP";
  const currentMonth = getCurrentMonthKey();

  const [isLoading, setIsLoading] = useState(true);
  const [quickExpenseOpen, setQuickExpenseOpen] = useState(false);
  const [walletView, setWalletView] =
    useState<WalletViewMode>(getSavedWalletView);
  const [scopeFilter, setScopeFilter] = useState<ScopeFilter>("ALL");
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>("ALL");
  const [collapsedGroups, setCollapsedGroups] = useState<
    Record<string, boolean>
  >({});

  const [accountsData, setAccountsData] = useState<ListAccountsResponse | null>(
    null,
  );
  const [accountsError, setAccountsError] = useState<string | null>(null);

  const [analyticsData, setAnalyticsData] =
    useState<MonthlyAnalyticsResponse | null>(null);
  const [analyticsError, setAnalyticsError] = useState<string | null>(null);

  const [forecastData, setForecastData] = useState<ForecastResponse | null>(
    null,
  );

  const [alertsData, setAlertsData] = useState<ListAlertsResponse | null>(null);
  const [alertsError, setAlertsError] = useState<string | null>(null);

  const [recentTransactions, setRecentTransactions] = useState<
    TransactionDto[]
  >([]);
  const [transactionsError, setTransactionsError] = useState<string | null>(
    null,
  );

  // Wire floating + FAB to QuickExpenseModal
  useEffect(() => {
    const onFab = (event: Event) => {
      event.preventDefault();
      setQuickExpenseOpen(true);
    };
    window.addEventListener("money-shift:fab", onFab);
    return () => window.removeEventListener("money-shift:fab", onFab);
  }, []);

  function handleWalletViewChange(next: WalletViewMode) {
    setWalletView(next);
    try {
      window.localStorage.setItem(WALLET_VIEW_STORAGE_KEY, next);
    } catch {
      // Ignore storage quota restrictions
    }
  }

  const loadOverview = useCallback(async () => {
    setIsLoading(true);

    const [accountsRes, analyticsRes, forecastRes, alertsRes, transactionsRes] =
      await Promise.allSettled([
        accountsApi.list(),
        budgetsApi.getMonthlyAnalytics(currentMonth),
        forecastApi.getBaseline(3),
        alertsApi.list(),
        transactionsApi.list({ page: 1, limit: 50 }),
      ]);

    const acc = unwrapSettled(accountsRes, "Unable to load account balances.");
    setAccountsData(acc.data);
    setAccountsError(acc.error);

    const anl = unwrapSettled(
      analyticsRes,
      "Unable to load monthly analytics.",
    );
    setAnalyticsData(anl.data);
    setAnalyticsError(anl.error);

    const fct = unwrapSettled(forecastRes, "Unable to load 3-month forecast.");
    setForecastData(fct.data);

    const alt = unwrapSettled(alertsRes, "Unable to load alerts.");
    setAlertsData(alt.data);
    setAlertsError(alt.error);

    const txs = unwrapSettled(
      transactionsRes,
      "Unable to load recent transactions.",
    );
    setRecentTransactions(txs.data?.transactions ?? []);
    setTransactionsError(txs.error);

    setIsLoading(false);
  }, [currentMonth]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const unreadAlerts = alertsData?.alerts.filter((a) => !a.is_read) ?? [];

  // Scope-filtered accounts & Hero Metric calculation (exact BigInt)
  const scopedAccounts = useMemo(() => {
    const all = accountsData?.accounts ?? [];
    if (scopeFilter === "LIQUID") return all.filter((a) => a.is_liquid);
    if (scopeFilter === "CREDIT") return all.filter((a) => a.type === "CREDIT");
    return all;
  }, [accountsData, scopeFilter]);

  const heroMetric = useMemo(() => {
    let total = 0n;
    for (const acc of scopedAccounts) {
      total += toBigIntMinor(acc.current_balance_minor);
    }
    const label =
      scopeFilter === "LIQUID"
        ? "AVAILABLE LIQUID BALANCE"
        : scopeFilter === "CREDIT"
          ? "LIABILITIES & CREDIT"
          : "NET WORTH";
    const caption =
      scopeFilter === "LIQUID"
        ? `Across ${scopedAccounts.length} liquid wallet(s) ready for spending.`
        : scopeFilter === "CREDIT"
          ? `Across ${scopedAccounts.length} credit card account(s).`
          : `Combined balance across ${scopedAccounts.length} active wallet(s).`;
    return { total, label, caption };
  }, [scopedAccounts, scopeFilter]);

  // Category-filtered & grouped wallets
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
    () => buildLast7DaysActivity(recentTransactions),
    [recentTransactions],
  );

  const budgetSummary = useMemo(() => {
    if (!analyticsData) return null;
    const capped = analyticsData.categories.filter(
      (c) => c.limitMinor !== null && c.limitMinor > 0,
    );

    let totalCapBig = 0n;
    let cappedSpentBig = 0n;
    for (const c of capped) {
      totalCapBig += toBigIntMinor(c.limitMinor!);
      cappedSpentBig += toBigIntMinor(c.spentMinor);
    }

    const headroomBig = totalCapBig - cappedSpentBig;
    const overallPct =
      totalCapBig > 0n ? Number((cappedSpentBig * 100n) / totalCapBig) : 0;

    const flagged = capped
      .filter(
        (c) =>
          c.status === "EXCEEDED" ||
          c.status === "WARNING" ||
          (c.pctUsed !== null && c.pctUsed >= 80),
      )
      .sort((a, b) => (b.pctUsed ?? 0) - (a.pctUsed ?? 0));

    return {
      cappedCount: capped.length,
      totalCapBig,
      cappedSpentBig,
      headroomBig,
      overallPct,
      flagged,
    };
  }, [analyticsData]);

  const month3Point =
    forecastData && forecastData.projections.length > 0
      ? forecastData.projections[forecastData.projections.length - 1]
      : null;

  function toggleGroup(type: AccountType) {
    setCollapsedGroups((prev) => ({ ...prev, [type]: !prev[type] }));
  }

  return (
    <div>
      {/* 1. Header & Hero Summary Section */}
      <header className="page-header">
        <div>
          <h1>Overview</h1>
          <p className="page-subtitle">
            Your financial snapshot and cashflow pulse for {currentMonth}.
          </p>
        </div>

        <div className="inline-actions">
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => setQuickExpenseOpen(true)}
          >
            + Add Expense
          </button>
          <Link
            to="/settings#wallet-management"
            className="icon-circle-btn"
            aria-label="Add new wallet"
            title="Add new wallet"
          >
            +
          </Link>
        </div>
      </header>

      <div className="section-stack">
        {/* Hero Metric Card */}
        <section
          className="bento-hero bento-hero-teal"
          aria-label="Primary financial balance"
        >
          <div className="bento-kicker">{heroMetric.label}</div>

          {isLoading && !accountsData ? (
            <p
              className="text-secondary"
              style={{ marginTop: "var(--space-2)" }}
            >
              Loading balances…
            </p>
          ) : accountsError ? (
            <div
              className="banner banner-error"
              role="alert"
              style={{ marginTop: "var(--space-3)" }}
            >
              {accountsError}
            </div>
          ) : (
            <>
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
            </>
          )}
        </section>

        {/* Primary 3-Pill Scope Filter */}
        <div
          className="pill-strip"
          role="group"
          aria-label="Balance scope filter"
        >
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

        {/* 2. Asymmetric Bento Insights Row (60% Narrative / 40% 7-Day Activity) */}
        <section className="bento-asymmetric" aria-label="Cashflow insights">
          <article className="bento-card">
            <div
              className="inline-actions"
              style={{ justifyContent: "space-between" }}
            >
              <span className="bento-kicker">CASHFLOW &amp; RUNWAY</span>
              <Link
                to="/forecast"
                style={{ fontSize: "var(--text-caption)", fontWeight: 700 }}
              >
                Forecast cashflow ›
              </Link>
            </div>

            {isLoading && !analyticsData ? (
              <p
                className="text-secondary"
                style={{ marginTop: "var(--space-3)" }}
              >
                Calculating monthly summary…
              </p>
            ) : analyticsError ? (
              <p
                className="text-secondary"
                style={{ marginTop: "var(--space-3)" }}
              >
                {analyticsError}
              </p>
            ) : analyticsData ? (
              <p
                style={{
                  marginTop: "var(--space-3)",
                  fontSize: "var(--text-body)",
                  color: "var(--ink-secondary)",
                }}
              >
                Net cashflow for {currentMonth} is{" "}
                <strong
                  className={
                    analyticsData.totals.netSavingsMinor < 0
                      ? "money-nowrap money-negative"
                      : "money-nowrap money-positive"
                  }
                >
                  {formatMinorToCurrency(
                    analyticsData.totals.netSavingsMinor,
                    currencyCode,
                    { showPlusSign: true },
                  )}
                </strong>{" "}
                (In{" "}
                <strong className="money-nowrap">
                  {formatMinorToCurrency(
                    analyticsData.totals.incomeMinor,
                    currencyCode,
                  )}
                </strong>{" "}
                · Out{" "}
                <strong className="money-nowrap">
                  {formatMinorToCurrency(
                    analyticsData.totals.totalExpenseMinor,
                    currencyCode,
                  )}
                </strong>
                ).
                {month3Point && forecastData && (
                  <>
                    {" "}
                    3-month runway projects{" "}
                    <strong
                      className={
                        month3Point.endingBalanceMinor < 0
                          ? "money-nowrap money-negative"
                          : "money-nowrap"
                      }
                    >
                      {formatMinorToCurrency(
                        month3Point.endingBalanceMinor,
                        currencyCode,
                      )}
                    </strong>{" "}
                    by {month3Point.monthKey}.
                  </>
                )}
              </p>
            ) : null}
          </article>

          <article className="bento-card">
            <div
              className="inline-actions"
              style={{ justifyContent: "space-between" }}
            >
              <span className="bento-kicker">7-DAY ACTIVITY</span>
              <span className="field-hint">Volume</span>
            </div>

            <div className="micro-bars" aria-label="Last 7 days ledger volume">
              {last7Days.map((day) => (
                <div
                  key={day.iso}
                  className="micro-bar-col"
                  title={`${day.iso}: ${formatMinorToCurrency(day.volumeMinor, currencyCode)}`}
                >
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

        {/* 3. Filtering & View Controls + Categorized Account Grid */}
        <section aria-labelledby="overview-wallets-heading">
          <div className="pill-strip" role="group" aria-label="Wallet category">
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
            <span className="field-hint" id="overview-wallets-heading">
              Tap any wallet to inspect its ledger.
            </span>

            <div
              className="segmented-toggle"
              role="group"
              aria-label="Wallet layout view"
            >
              <button
                type="button"
                className="segmented-btn"
                aria-pressed={walletView === "CARD"}
                onClick={() => handleWalletViewChange("CARD")}
              >
                Grid
              </button>
              <button
                type="button"
                className="segmented-btn"
                aria-pressed={walletView === "LIST"}
                onClick={() => handleWalletViewChange("LIST")}
              >
                List
              </button>
            </div>
          </div>

          {isLoading && !accountsData ? (
            <div className="bento-card">
              <p className="text-secondary">Loading wallets…</p>
            </div>
          ) : groupedAccounts.length === 0 ? (
            <div className="empty-state">
              <div className="empty-state-title">No wallets in this view</div>
              <p className="empty-state-body">
                Adjust your scope/category pills or add a wallet in{" "}
                <Link to="/settings#wallet-management">Settings</Link>.
              </p>
            </div>
          ) : (
            <div className="section-stack" style={{ gap: "var(--space-4)" }}>
              {groupedAccounts.map((group) => {
                const isCollapsed = Boolean(collapsedGroups[group.type]);
                return (
                  <div key={group.type}>
                    <button
                      type="button"
                      onClick={() => toggleGroup(group.type)}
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
                        style={{
                          fontWeight: 700,
                          fontSize: "var(--text-ui)",
                        }}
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
                              onClick={() =>
                                navigate(`/accounts?accountId=${acc.id}`)
                              }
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
                              onClick={() =>
                                navigate(`/accounts?accountId=${acc.id}`)
                              }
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
          )}
        </section>

        {/* 4. Budget Health & Unread Alerts Bento Row */}
        <div className="two-col-grid">
          <section
            className="bento-card"
            aria-labelledby="overview-budget-heading"
          >
            <div className="section-header-row">
              <div>
                <div className="bento-kicker">MONTHLY CAPS</div>
                <h2 id="overview-budget-heading">Budget Health</h2>
              </div>
              <Link to="/budgets" className="btn btn-secondary btn-sm">
                Budgets
              </Link>
            </div>

            {isLoading && !analyticsData ? (
              <p className="text-secondary">Loading budget caps…</p>
            ) : analyticsError ? (
              <div className="banner banner-error" role="alert">
                {analyticsError}
              </div>
            ) : budgetSummary && budgetSummary.cappedCount === 0 ? (
              <div className="empty-state">
                <div className="empty-state-title">
                  No monthly caps set for {currentMonth}
                </div>
                <p className="empty-state-body">
                  Configure category spending caps in{" "}
                  <Link to="/budgets">Budgets</Link> to track utilization.
                </p>
              </div>
            ) : budgetSummary ? (
              <div>
                <div
                  className="inline-actions"
                  style={{
                    justifyContent: "space-between",
                    marginBottom: "var(--space-2)",
                  }}
                >
                  <span className="tabular-nums">
                    <strong>
                      {formatMinorToCurrency(
                        budgetSummary.cappedSpentBig,
                        currencyCode,
                      )}
                    </strong>{" "}
                    <span className="text-secondary">
                      of{" "}
                      {formatMinorToCurrency(
                        budgetSummary.totalCapBig,
                        currencyCode,
                      )}
                    </span>
                  </span>
                  <span
                    className={
                      budgetSummary.headroomBig < 0n
                        ? "money-nowrap money-negative"
                        : "money-nowrap money-positive"
                    }
                    style={{ fontSize: "var(--text-label)", fontWeight: 700 }}
                  >
                    {budgetSummary.headroomBig < 0n
                      ? `Over ${formatMinorToCurrency(-budgetSummary.headroomBig, currencyCode)}`
                      : `${formatMinorToCurrency(budgetSummary.headroomBig, currencyCode)} left`}
                  </span>
                </div>

                <div
                  className="meter-track"
                  role="progressbar"
                  aria-label="Overall monthly budget utilization"
                  aria-valuenow={budgetSummary.overallPct}
                  aria-valuemin={0}
                  aria-valuemax={100}
                >
                  <div
                    className={
                      budgetSummary.overallPct >= 100
                        ? "meter-fill meter-fill-danger"
                        : budgetSummary.overallPct >= 80
                          ? "meter-fill meter-fill-warning"
                          : "meter-fill"
                    }
                    style={{
                      width: `${Math.min(100, Math.max(0, budgetSummary.overallPct))}%`,
                    }}
                  />
                </div>

                {budgetSummary.flagged.length > 0 ? (
                  <ul className="budget-flag-list">
                    {budgetSummary.flagged.map((cat) => {
                      const isOver =
                        cat.status === "EXCEEDED" || (cat.pctUsed ?? 0) >= 100;
                      const diff =
                        cat.limitMinor !== null
                          ? subtractMinorUnits(cat.limitMinor, cat.spentMinor)
                          : 0n;
                      return (
                        <li
                          key={cat.categoryId ?? cat.categoryName}
                          className="budget-flag-item"
                        >
                          <div>
                            <strong>{cat.categoryName}</strong>
                            <div className="cell-sub tabular-nums">
                              {cat.pctUsed ?? 0}% used ·{" "}
                              {diff < 0n
                                ? `Over ${formatMinorToCurrency(-diff, currencyCode)}`
                                : `${formatMinorToCurrency(diff, currencyCode)} left`}
                            </div>
                          </div>
                          <span
                            className={
                              isOver
                                ? "badge badge-danger"
                                : "badge badge-warning"
                            }
                          >
                            {isOver ? "Exceeded" : "Approaching"}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <p
                    className="field-hint"
                    style={{ marginTop: "var(--space-3)" }}
                  >
                    All {budgetSummary.cappedCount} capped categories are under
                    80% utilization.
                  </p>
                )}
              </div>
            ) : null}
          </section>

          <section
            className="bento-card"
            aria-labelledby="overview-alerts-heading"
          >
            <div className="section-header-row">
              <div>
                <div className="bento-kicker">NOTIFICATIONS</div>
                <h2 id="overview-alerts-heading">Unread Alerts</h2>
              </div>
              <Link to="/alerts" className="btn btn-secondary btn-sm">
                Alerts ({unreadAlerts.length})
              </Link>
            </div>

            {isLoading && !alertsData ? (
              <p className="text-secondary">Loading alerts…</p>
            ) : alertsError ? (
              <div className="banner banner-error" role="alert">
                {alertsError}
              </div>
            ) : unreadAlerts.length === 0 ? (
              <div className="empty-state">
                <div className="empty-state-title">All caught up</div>
                <p className="empty-state-body">
                  No unread budget threshold or runway warnings.
                </p>
              </div>
            ) : (
              <ul className="alert-list">
                {unreadAlerts.slice(0, 3).map((alert) => (
                  <li
                    key={alert.id}
                    className={`alert-item is-unread severity-${alert.severity.toLowerCase()}`}
                  >
                    <div>
                      <div className="alert-meta">
                        <span
                          className={
                            alert.severity === "CRITICAL"
                              ? "badge badge-danger"
                              : alert.severity === "WARNING"
                                ? "badge badge-warning"
                                : "badge badge-info"
                          }
                        >
                          {alert.severity}
                        </span>
                      </div>
                      <p className="alert-message">{alert.message}</p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        {/* 5. Financial Advisor Bento Card */}
        <AiAdvisorPanel monthKey={currentMonth} />

        {/* 6. Recent Transactions Bento Card */}
        <section
          className="bento-card"
          aria-labelledby="overview-recent-tx-heading"
        >
          <div className="section-header-row">
            <div>
              <div className="bento-kicker">LATEST ACTIVITY</div>
              <h2 id="overview-recent-tx-heading">Recent Transactions</h2>
            </div>
            <Link to="/transactions" className="btn btn-secondary btn-sm">
              Full ledger
            </Link>
          </div>

          {isLoading && recentTransactions.length === 0 ? (
            <p className="text-secondary">Loading recent transactions…</p>
          ) : transactionsError ? (
            <div className="banner banner-error" role="alert">
              {transactionsError}
            </div>
          ) : recentTransactions.length === 0 ? (
            <div className="empty-state">
              <div className="empty-state-title">No transactions yet</div>
              <p className="empty-state-body">
                Tap <strong>+ Add Expense</strong> above or the floating{" "}
                <strong>+</strong> button to record activity.
              </p>
            </div>
          ) : (
            <div>
              {recentTransactions.slice(0, 5).map((tx) => {
                const inflow = isInflowType(tx.type);
                const signedMinor = inflow ? tx.amount_minor : -tx.amount_minor;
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
                        <div className="data-card-title">{tx.merchant_raw}</div>
                        <div className="data-card-meta">
                          <span className="tabular-nums">{tx.occurred_on}</span>
                          <span>•</span>
                          <span>{tx.account_name}</span>
                          <span>•</span>
                          <span>
                            {tx.category_name ?? formatTransactionType(tx.type)}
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
                      {formatMinorToCurrency(signedMinor, currencyCode, {
                        showPlusSign: true,
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      <QuickExpenseModal
        open={quickExpenseOpen}
        accounts={accountsData?.accounts ?? []}
        currencyCode={currencyCode}
        onClose={() => setQuickExpenseOpen(false)}
        onCreated={loadOverview}
      />
    </div>
  );
}
