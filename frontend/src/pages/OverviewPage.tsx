import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { accountsApi, type ListAccountsResponse } from "../api/accounts.api";
import { alertsApi, type ListAlertsResponse } from "../api/alerts.api";
import { budgetsApi, type MonthlyAnalyticsResponse } from "../api/budgets.api";
import { ApiClientError } from "../api/client";
import { forecastApi, type ForecastResponse } from "../api/forecast.api";
import {
  transactionsApi,
  type TransactionDto,
  type TransactionType,
} from "../api/transactions.api";
import { useAuth } from "../context/AuthContext";
import { formatMinorToCurrency } from "../utils/money";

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

  return (
    <div>
      <header className="page-header">
        <div>
          <h1>Overview</h1>
          <p className="page-subtitle">
            Consolidated cash position, {currentMonth} activity, and 3-month
            runway outlook.
          </p>
        </div>

        <div className="inline-actions">
          <button
            type="button"
            className="btn btn-secondary"
            disabled={isLoading}
            onClick={() => void loadOverview()}
          >
            {isLoading ? "Refreshing…" : "Refresh"}
          </button>
          <Link to="/transactions" className="btn btn-primary">
            Open ledger
          </Link>
        </div>
      </header>

      {isLoading ? (
        <section className="surface">
          <p className="text-secondary" role="status" aria-live="polite">
            Loading financial overview…
          </p>
        </section>
      ) : (
        <div className="section-stack">
          {/* 1. Executive Financial Position Strip */}
          <section
            className="surface"
            aria-labelledby="overview-position-heading"
          >
            <div className="section-header-row">
              <div>
                <h2 id="overview-position-heading">Financial Position</h2>
                <p className="page-subtitle">
                  Verified figures across accounts, {currentMonth} ledger
                  activity, and 3-month projection.
                </p>
              </div>
            </div>

            <div className="metric-strip">
              <div className="metric-cell">
                <div className="metric-cell-label">
                  Available Liquid Balance
                </div>
                {accountsData ? (
                  <>
                    <div
                      className={
                        accountsData.liquidBalanceMinor < 0
                          ? "metric-cell-value money-negative"
                          : "metric-cell-value"
                      }
                    >
                      {formatMinorToCurrency(
                        accountsData.liquidBalanceMinor,
                        currencyCode,
                      )}
                    </div>
                    <div className="metric-cell-note">
                      Across{" "}
                      {accountsData.accounts.filter((a) => a.is_liquid).length}{" "}
                      liquid account(s)
                    </div>
                  </>
                ) : (
                  <div
                    className="field-error"
                    style={{ marginTop: "var(--space-1)" }}
                  >
                    {accountsError ?? "Unavailable"}
                  </div>
                )}
              </div>

              <div className="metric-cell">
                <div className="metric-cell-label">
                  {currentMonth} Net Savings
                </div>
                {analyticsData ? (
                  <>
                    <div
                      className={
                        analyticsData.totals.netSavingsMinor < 0
                          ? "metric-cell-value money-negative"
                          : "metric-cell-value money-positive"
                      }
                    >
                      {formatMinorToCurrency(
                        analyticsData.totals.netSavingsMinor,
                        currencyCode,
                        { showPlusSign: true },
                      )}
                    </div>
                    <div className="metric-cell-note tabular-nums">
                      In{" "}
                      {formatMinorToCurrency(
                        analyticsData.totals.incomeMinor,
                        currencyCode,
                      )}{" "}
                      · Out{" "}
                      {formatMinorToCurrency(
                        analyticsData.totals.totalExpenseMinor,
                        currencyCode,
                      )}
                    </div>
                  </>
                ) : (
                  <div
                    className="field-error"
                    style={{ marginTop: "var(--space-1)" }}
                  >
                    {analyticsError ?? "Unavailable"}
                  </div>
                )}
              </div>

              <div className="metric-cell">
                <div className="metric-cell-label">3-Month Projected Low</div>
                {forecastData ? (
                  <>
                    <div
                      className={
                        forecastData.summary.lowestProjectedBalanceMinor < 0
                          ? "metric-cell-value money-negative"
                          : "metric-cell-value"
                      }
                    >
                      {formatMinorToCurrency(
                        forecastData.summary.lowestProjectedBalanceMinor,
                        currencyCode,
                      )}
                    </div>
                    <div className="metric-cell-note tabular-nums">
                      {forecastData.summary.hasNegativeRunway
                        ? `Deficit projected in ${forecastData.summary.firstDeficitMonth}`
                        : `Lowest in ${forecastData.summary.lowestBalanceMonth} (Positive runway)`}
                    </div>
                  </>
                ) : (
                  <div
                    className="field-error"
                    style={{ marginTop: "var(--space-1)" }}
                  >
                    {forecastError ?? "Unavailable"}
                  </div>
                )}
              </div>

              <div className="metric-cell">
                <div className="metric-cell-label">Unread Alerts</div>
                {alertsData ? (
                  <>
                    <div
                      className={
                        alertsData.unreadCount > 0
                          ? "metric-cell-value money-negative"
                          : "metric-cell-value"
                      }
                    >
                      {alertsData.unreadCount}
                    </div>
                    <div className="metric-cell-note">
                      <Link to="/alerts">Review alert center</Link>
                    </div>
                  </>
                ) : (
                  <div
                    className="field-error"
                    style={{ marginTop: "var(--space-1)" }}
                  >
                    {alertsError ?? "Unavailable"}
                  </div>
                )}
              </div>
            </div>
          </section>

          {/* 2. Accounts Snapshot & Active Alerts */}
          <div className="two-col-grid">
            <section
              className="surface"
              aria-labelledby="overview-accounts-heading"
            >
              <div className="section-header-row">
                <h2 id="overview-accounts-heading">Accounts</h2>
                <Link to="/accounts" className="btn btn-secondary btn-sm">
                  Manage accounts
                </Link>
              </div>

              {accountsError && (
                <div className="banner banner-error" role="alert">
                  {accountsError}
                </div>
              )}

              {accountsData && accountsData.accounts.length === 0 && (
                <div className="empty-state">
                  <div className="empty-state-title">No accounts yet</div>
                  <p className="empty-state-body">
                    Add a checking, savings, cash, or credit account to track
                    balances.
                  </p>
                </div>
              )}

              {accountsData && accountsData.accounts.length > 0 && (
                <div className="table-scroll">
                  <table className="ledger-table">
                    <thead>
                      <tr>
                        <th scope="col">Account</th>
                        <th scope="col">Liquidity</th>
                        <th scope="col" className="col-num">
                          Balance ({currencyCode})
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {accountsData.accounts.map((acc) => (
                        <tr key={acc.id}>
                          <td>
                            <strong>{acc.name}</strong>
                          </td>
                          <td>
                            <span
                              className={
                                acc.is_liquid
                                  ? "badge badge-essential"
                                  : "badge"
                              }
                            >
                              {acc.is_liquid ? "Liquid" : "Non-liquid"}
                            </span>
                          </td>
                          <td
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
                </div>
              )}
            </section>

            <section
              className="surface"
              aria-labelledby="overview-alerts-heading"
            >
              <div className="section-header-row">
                <h2 id="overview-alerts-heading">Attention Required</h2>
                <Link to="/alerts" className="btn btn-secondary btn-sm">
                  View all alerts
                </Link>
              </div>

              {alertsError && (
                <div className="banner banner-error" role="alert">
                  {alertsError}
                </div>
              )}

              {alertsData && unreadAlerts.length === 0 && (
                <div className="empty-state">
                  <div className="empty-state-title">No unread alerts</div>
                  <p className="empty-state-body">
                    All budget threshold warnings have been reviewed. Visit{" "}
                    <Link to="/budgets">Budgets</Link> or{" "}
                    <Link to="/forecast">Forecast</Link> to inspect upcoming
                    limits.
                  </p>
                </div>
              )}

              {alertsData && unreadAlerts.length > 0 && (
                <ul className="alert-list">
                  {unreadAlerts.slice(0, 3).map((alert) => (
                    <li
                      key={alert.id}
                      className={
                        alert.severity === "CRITICAL"
                          ? "alert-item is-unread severity-critical"
                          : alert.severity === "WARNING"
                            ? "alert-item is-unread severity-warning"
                            : "alert-item is-unread severity-info"
                      }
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

          {/* 3. Recent Ledger Activity */}
          <section
            className="surface"
            aria-labelledby="overview-recent-heading"
          >
            <div className="section-header-row">
              <div>
                <h2 id="overview-recent-heading">Recent Ledger Entries</h2>
                <p className="page-subtitle">
                  Latest 5 recorded transactions across all accounts.
                </p>
              </div>
              <Link to="/transactions" className="btn btn-secondary btn-sm">
                View full ledger
              </Link>
            </div>

            {transactionsError && (
              <div className="banner banner-error" role="alert">
                {transactionsError}
              </div>
            )}

            {!transactionsError && recentTransactions.length === 0 && (
              <div className="empty-state">
                <div className="empty-state-title">
                  No transactions recorded yet
                </div>
                <p className="empty-state-body">
                  Record income, expenses, or import a bank CSV file in{" "}
                  <Link to="/transactions">Transactions</Link>.
                </p>
              </div>
            )}

            {!transactionsError && recentTransactions.length > 0 && (
              <div className="table-scroll">
                <table className="ledger-table">
                  <thead>
                    <tr>
                      <th scope="col">Date</th>
                      <th scope="col">Merchant / Note</th>
                      <th scope="col">Account</th>
                      <th scope="col">Category</th>
                      <th scope="col">Type</th>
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
                          <td className="tabular-nums text-secondary">
                            {tx.occurred_on}
                          </td>
                          <td>
                            <strong>{tx.merchant_raw}</strong>
                          </td>
                          <td>{tx.account_name}</td>
                          <td>
                            {tx.category_name ?? (
                              <span className="text-muted">Uncategorized</span>
                            )}
                          </td>
                          <td>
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
                          </td>
                          <td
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
                                {
                                  showPlusSign: true,
                                },
                              )}
                            </strong>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
