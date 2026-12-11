import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  accountsApi,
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
const WALLET_VIEW_STORAGE_KEY = "money_shift_wallet_view";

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
      return "Credit Card";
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

export function OverviewPage() {
  const { user } = useAuth();
  const currencyCode = user?.currency_code ?? "PHP";
  const currentMonth = getCurrentMonthKey();

  const [isLoading, setIsLoading] = useState(true);
  const [quickExpenseOpen, setQuickExpenseOpen] = useState(false);
  const [walletView, setWalletView] = useState<WalletViewMode>(getSavedWalletView);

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
  const [forecastError, setForecastError] = useState<string | null>(null);

  const [alertsData, setAlertsData] = useState<ListAlertsResponse | null>(null);
  const [alertsError, setAlertsError] = useState<string | null>(null);

  const [recentTransactions, setRecentTransactions] = useState<
    TransactionDto[]
  >([]);
  const [transactionsError, setTransactionsError] = useState<string | null>(
    null,
  );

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
        transactionsApi.list({ page: 1, limit: 5 }),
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
    setForecastError(fct.error);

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

  return (
    <div>
      <header className="page-header">
        <div>
          <h1>Overview</h1>
          <p className="page-subtitle">
            Financial position, wallets, budget health, and 3-month runway for{" "}
            {currentMonth}.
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
        </div>
      </header>

      <div className="section-stack">
        {/* 1. Primary KPI Card Row */}
        <section className="overview-kpi-grid" aria-label="Financial summary">
          {/* Card A: Available Liquid Balance */}
          <article className="kpi-card">
            <div className="kpi-card-header">
              <span className="kpi-card-label">Available Liquid Balance</span>
              <Link to="/accounts" className="field-hint">
                Accounts
              </Link>
            </div>

            {isLoading && !accountsData ? (
              <p className="text-secondary">Loading…</p>
            ) : accountsError ? (
              <div className="banner banner-error" role="alert">
                {accountsError}
              </div>
            ) : accountsData ? (
              <>
                <div
                  className={
                    accountsData.liquidBalanceMinor < 0
                      ? "kpi-card-value money-negative"
                      : "kpi-card-value"
                  }
                >
                  {formatMinorToCurrency(
                    accountsData.liquidBalanceMinor,
                    currencyCode,
                  )}
                </div>
                <div className="kpi-card-meta">
                  <span>
                    {accountsData.accounts.filter((a) => a.is_liquid).length}{" "}
                    liquid of {accountsData.accounts.length} wallets
                  </span>
                  <Link to="/settings#wallet-management">+ Add wallet</Link>
                </div>
              </>
            ) : null}
          </article>

          {/* Card B: Monthly Cashflow */}
          <article className="kpi-card">
            <div className="kpi-card-header">
              <span className="kpi-card-label">
                {currentMonth} Net Cashflow
              </span>
              <Link to="/analytics" className="field-hint">
                Analytics
              </Link>
            </div>

            {isLoading && !analyticsData ? (
              <p className="text-secondary">Loading…</p>
            ) : analyticsError ? (
              <div className="banner banner-error" role="alert">
                {analyticsError}
              </div>
            ) : analyticsData ? (
              <>
                <div
                  className={
                    analyticsData.totals.netSavingsMinor < 0
                      ? "kpi-card-value money-negative"
                      : "kpi-card-value money-positive"
                  }
                >
                  {formatMinorToCurrency(
                    analyticsData.totals.netSavingsMinor,
                    currencyCode,
                    { showPlusSign: true },
                  )}
                </div>
                <div className="kpi-card-meta tabular-nums">
                  <span className="money-positive">
                    In{" "}
                    {formatMinorToCurrency(
                      analyticsData.totals.incomeMinor,
                      currencyCode,
                    )}
                  </span>
                  <span className="money-negative">
                    Out{" "}
                    {formatMinorToCurrency(
                      analyticsData.totals.totalExpenseMinor,
                      currencyCode,
                    )}
                  </span>
                </div>
              </>
            ) : null}
          </article>

          {/* Card C: 3-Month Runway Outlook */}
          <article className="kpi-card">
            <div className="kpi-card-header">
              <span className="kpi-card-label">3-Month Projected Ending</span>
              <Link to="/forecast" className="field-hint">
                Forecast
              </Link>
            </div>

            {isLoading && !forecastData ? (
              <p className="text-secondary">Loading…</p>
            ) : forecastError ? (
              <div className="banner banner-error" role="alert">
                {forecastError}
              </div>
            ) : forecastData && month3Point ? (
              <>
                <div
                  className={
                    month3Point.endingBalanceMinor < 0
                      ? "kpi-card-value money-negative"
                      : "kpi-card-value"
                  }
                >
                  {formatMinorToCurrency(
                    month3Point.endingBalanceMinor,
                    currencyCode,
                  )}
                </div>
                <div className="kpi-card-meta">
                  <span
                    className={
                      forecastData.summary.hasNegativeRunway
                        ? "badge badge-danger"
                        : "badge badge-essential"
                    }
                  >
                    {forecastData.summary.hasNegativeRunway
                      ? "Deficit risk"
                      : "Positive runway"}
                  </span>
                  <span className="tabular-nums">
                    Target {month3Point.monthKey}
                  </span>
                </div>
              </>
            ) : null}
          </article>
        </section>

        {/* 2. Wallets Section with Card / List Toggle */}
        <section className="surface" aria-labelledby="overview-wallets-heading">
          <div className="section-header-row">
            <div>
              <h2 id="overview-wallets-heading">Wallets</h2>
              <p className="page-subtitle">
                Live balances across your checking, savings, cash, and credit
                accounts.
              </p>
            </div>

            <div className="inline-actions">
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
                  Card View
                </button>
                <button
                  type="button"
                  className="segmented-btn"
                  aria-pressed={walletView === "LIST"}
                  onClick={() => handleWalletViewChange("LIST")}
                >
                  List View
                </button>
              </div>
              <Link to="/accounts" className="btn btn-secondary btn-sm">
                Manage
              </Link>
            </div>
          </div>

          {isLoading && !accountsData ? (
            <p className="text-secondary">Loading wallets…</p>
          ) : accountsError ? (
            <div className="banner banner-error" role="alert">
              {accountsError}
            </div>
          ) : accountsData && accountsData.accounts.length === 0 ? (
            <div className="empty-state">
              <div className="empty-state-title">No wallets configured</div>
              <p className="empty-state-body">
                Add your first wallet in{" "}
                <Link to="/settings#wallet-management">Settings</Link> to start
                tracking balances.
              </p>
            </div>
          ) : accountsData ? (
            walletView === "CARD" ? (
              <div className="wallet-card-grid">
                {accountsData.accounts.map((acc) => (
                  <div key={acc.id} className="wallet-card">
                    <div className="wallet-card-top">
                      <div>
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
                          ? "wallet-card-balance money-negative"
                          : "wallet-card-balance"
                      }
                    >
                      {formatMinorToCurrency(
                        acc.current_balance_minor,
                        currencyCode,
                      )}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <table className="ledger-table responsive-table">
                <thead>
                  <tr>
                    <th scope="col">Wallet</th>
                    <th scope="col">Liquidity</th>
                    <th scope="col" className="col-num">
                      Balance ({currencyCode})
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {accountsData.accounts.map((acc) => (
                    <tr key={acc.id}>
                      <td data-label="Wallet">
                        <div className="cell-primary">{acc.name}</div>
                        <div className="cell-sub">
                          {formatAccountType(acc.type)}
                        </div>
                      </td>
                      <td data-label="Liquidity">
                        <span
                          className={
                            acc.is_liquid ? "badge badge-essential" : "badge"
                          }
                        >
                          {acc.is_liquid ? "Liquid" : "Non-liquid"}
                        </span>
                      </td>
                      <td
                        data-label={`Balance (${currencyCode})`}
                        className={
                          acc.current_balance_minor < 0
                            ? "col-num money-negative"
                            : "col-num"
                        }
                      >
                        <strong>
                          {formatMinorToCurrency(
                            acc.current_balance_minor,
                            currencyCode,
                          )}
                        </strong>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )
          ) : null}
        </section>

        {/* 3. Mini Budget Insight Card + Unread Alerts Card */}
        <div className="two-col-grid">
          <section
            className="surface"
            aria-labelledby="overview-budget-heading"
          >
            <div className="section-header-row">
              <div>
                <h2 id="overview-budget-heading">Budget Health</h2>
                <p className="page-subtitle">
                  {currentMonth} capped spending &amp; headroom
                </p>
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
                  <Link to="/budgets">Budgets</Link> to monitor threshold
                  utilization.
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
                        ? "tabular-nums money-negative"
                        : "tabular-nums money-positive"
                    }
                    style={{ fontSize: "var(--text-label)", fontWeight: 600 }}
                  >
                    {budgetSummary.headroomBig < 0n
                      ? `Over by ${formatMinorToCurrency(-budgetSummary.headroomBig, currencyCode)}`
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
            className="surface"
            aria-labelledby="overview-alerts-heading"
          >
            <div className="section-header-row">
              <div>
                <h2 id="overview-alerts-heading">Unread Alerts</h2>
                <p className="page-subtitle">
                  Threshold and runway warnings requiring review
                </p>
              </div>
              <Link to="/alerts" className="btn btn-secondary btn-sm">
                Alert center ({unreadAlerts.length})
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

        <AiAdvisorPanel monthKey={currentMonth} />

        {/* 4. Recent Transactions Card */}
        <section
          className="surface"
          aria-labelledby="overview-recent-tx-heading"
        >
          <div className="section-header-row">
            <div>
              <h2 id="overview-recent-tx-heading">Recent Transactions</h2>
              <p className="page-subtitle">Latest 5 recorded ledger entries</p>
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
                Click <strong>+ Add Expense</strong> above or open{" "}
                <Link to="/transactions">Transactions</Link> to record activity.
              </p>
            </div>
          ) : (
            <table className="ledger-table responsive-table">
              <thead>
                <tr>
                  <th scope="col">Date</th>
                  <th scope="col">Merchant &amp; Account</th>
                  <th scope="col">Category &amp; Type</th>
                  <th scope="col" className="col-num">
                    Amount ({currencyCode})
                  </th>
                </tr>
              </thead>
              <tbody>
                {recentTransactions.map((tx) => {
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
                        <div className="cell-primary">{tx.merchant_raw}</div>
                        <div className="cell-sub">{tx.account_name}</div>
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
                          <span>{tx.category_name ?? "Uncategorized"}</span>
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
                          {formatMinorToCurrency(signedMinor, currencyCode, {
                            showPlusSign: true,
                          })}
                        </strong>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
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
