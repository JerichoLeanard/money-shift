import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  budgetsApi,
  type BudgetStatus,
  type MonthlyAnalyticsResponse,
} from "../api/budgets.api";
import { ApiClientError } from "../api/client";
import { AiAdvisorPanel } from "../components/AiAdvisorPanel";
import { useAuth } from "../context/AuthContext";
import { formatMinorToCurrency, toBigIntMinor } from "../utils/money";

function getCurrentMonthKey(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  return `${year}-${month}`;
}

function formatBudgetStatusLabel(status: BudgetStatus): {
  label: string;
  className: string;
} {
  switch (status) {
    case "OK":
      return { label: "Within Cap", className: "badge badge-income" };
    case "WARNING":
      return { label: "Warning (80%+)", className: "badge badge-warning" };
    case "EXCEEDED":
      return { label: "Exceeded", className: "badge badge-danger" };
    case "NO_CAP":
      return { label: "No Cap", className: "badge" };
  }
}

export function AnalyticsPage() {
  const { user } = useAuth();
  const currencyCode = user?.currency_code ?? "PHP";

  const [monthKey, setMonthKey] = useState<string>(getCurrentMonthKey);
  const [data, setData] = useState<MonthlyAnalyticsResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadAnalytics = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const res = await budgetsApi.getMonthlyAnalytics(monthKey);
      setData(res);
    } catch (err: unknown) {
      if (err instanceof ApiClientError) {
        setLoadError(err.message);
      } else {
        setLoadError("Unable to load monthly analytics right now.");
      }
    } finally {
      setIsLoading(false);
    }
  }, [monthKey]);

  useEffect(() => {
    void loadAnalytics();
  }, [loadAnalytics]);

  const derivedRatios = useMemo(() => {
    if (!data) {
      return {
        uncategorizedSharePct: 0,
        savingsRatePct: null as number | null,
      };
    }

    const totalExpense = toBigIntMinor(data.totals.totalExpenseMinor);
    const uncategorized = toBigIntMinor(data.totals.uncategorizedExpenseMinor);
    const income = toBigIntMinor(data.totals.incomeMinor);
    const netSavings = toBigIntMinor(data.totals.netSavingsMinor);

    const uncategorizedSharePct =
      totalExpense > 0n ? Number((uncategorized * 100n) / totalExpense) : 0;

    const savingsRatePct =
      income > 0n ? Number((netSavings * 100n) / income) : null;

    return { uncategorizedSharePct, savingsRatePct };
  }, [data]);

  const hasAnyActivity = Boolean(
    data &&
    (data.totals.incomeMinor > 0 ||
      data.totals.totalExpenseMinor > 0 ||
      data.categories.length > 0),
  );

  return (
    <div>
      <header className="page-header">
        <div>
          <h1>Analytics</h1>
          <p className="page-subtitle">
            Monthly income, net savings, and Essential vs. Luxury spending
            distribution.
          </p>
        </div>

        <div className="field" style={{ minWidth: "180px" }}>
          <label htmlFor="analytics-month-picker" className="field-label">
            Reporting month
          </label>
          <input
            id="analytics-month-picker"
            type="month"
            className="field-input tabular-nums"
            value={monthKey}
            onChange={(e) => {
              if (e.target.value) {
                setMonthKey(e.target.value);
              }
            }}
          />
        </div>
      </header>

      {isLoading && (
        <section className="surface">
          <p className="text-secondary" role="status" aria-live="polite">
            Calculating monthly analytics for {monthKey}…
          </p>
        </section>
      )}

      {!isLoading && loadError && (
        <section className="surface">
          <div className="banner banner-error" role="alert">
            <p>{loadError}</p>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              style={{ marginTop: "var(--space-3)" }}
              onClick={() => void loadAnalytics()}
            >
              Retry
            </button>
          </div>
        </section>
      )}

      {!isLoading && !loadError && data && !hasAnyActivity && (
        <section className="surface">
          <div className="empty-state">
            <div className="empty-state-title">
              No recorded activity for {data.monthKey}
            </div>
            <p className="empty-state-body">
              There are no income or expense entries recorded in {data.monthKey}
              . Select another month above or record entries in{" "}
              <Link to="/transactions">Transactions</Link>.
            </p>
          </div>
        </section>
      )}

      {!isLoading && !loadError && data && hasAnyActivity && (
        <div className="section-stack">
          <AiAdvisorPanel monthKey={monthKey} />
          {/* 1. Monthly Cashflow Summary */}
          <section
            className="surface"
            aria-labelledby="monthly-summary-heading"
          >
            <div className="section-header-row">
              <div>
                <h2 id="monthly-summary-heading">
                  Cashflow Summary ({data.monthKey})
                </h2>
                <p className="page-subtitle">
                  Internal account transfers are excluded so income and expenses
                  are never double-counted.
                </p>
              </div>
              <Link to="/budgets" className="btn btn-secondary btn-sm">
                Manage caps
              </Link>
            </div>

            <div className="metric-strip">
              <div className="metric-cell">
                <div className="metric-cell-label">Total Income</div>
                <div className="metric-cell-value money-positive">
                  {formatMinorToCurrency(
                    data.totals.incomeMinor,
                    currencyCode,
                    {
                      showPlusSign: true,
                    },
                  )}
                </div>
                <div className="metric-cell-note">Actual ledger inflows</div>
              </div>

              <div className="metric-cell">
                <div className="metric-cell-label">Total Expenses</div>
                <div className="metric-cell-value money-negative">
                  {formatMinorToCurrency(
                    -data.totals.totalExpenseMinor,
                    currencyCode,
                  )}
                </div>
                <div className="metric-cell-note tabular-nums">
                  {data.totals.expenseMomChangePct !== null
                    ? `${data.totals.expenseMomChangePct > 0 ? "+" : ""}${data.totals.expenseMomChangePct}% vs. prior month`
                    : "No prior-month baseline"}
                </div>
              </div>

              <div className="metric-cell">
                <div className="metric-cell-label">Net Savings</div>
                <div
                  className={
                    data.totals.netSavingsMinor < 0
                      ? "metric-cell-value money-negative"
                      : "metric-cell-value money-positive"
                  }
                >
                  {formatMinorToCurrency(
                    data.totals.netSavingsMinor,
                    currencyCode,
                    { showPlusSign: true },
                  )}
                </div>
                <div className="metric-cell-note tabular-nums">
                  {derivedRatios.savingsRatePct !== null
                    ? `${derivedRatios.savingsRatePct}% of monthly income`
                    : "No income recorded this month"}
                </div>
              </div>

              <div className="metric-cell">
                <div className="metric-cell-label">
                  Essential / Luxury Split
                </div>
                <div className="metric-cell-value">
                  {data.totals.essentialSharePct}% /{" "}
                  {data.totals.luxurySharePct}%
                </div>
                <div className="metric-cell-note">
                  Share of total monthly expenses
                </div>
              </div>
            </div>
          </section>

          {/* 2. Essential vs. Luxury Breakdown */}
          <section className="surface" aria-labelledby="spending-mix-heading">
            <h2 id="spending-mix-heading">
              Essential vs. Luxury Spending ({data.monthKey})
            </h2>
            <p
              className="page-subtitle"
              style={{ marginBottom: "var(--space-4)" }}
            >
              Separating fixed essentials from discretionary luxury spending
              powers your What-If runway simulations.
            </p>

            {data.totals.totalExpenseMinor === 0 ? (
              <div className="empty-state">
                <div className="empty-state-title">
                  No expenses recorded in {data.monthKey}
                </div>
                <p className="empty-state-body">
                  Essential and Luxury spending ratios will appear once expense
                  transactions are posted.
                </p>
              </div>
            ) : (
              <>
                <div
                  className="stacked-bar"
                  role="img"
                  aria-label={`Expense mix: ${data.totals.essentialSharePct}% Essential, ${data.totals.luxurySharePct}% Luxury, ${derivedRatios.uncategorizedSharePct}% Uncategorized`}
                >
                  {data.totals.essentialMinor > 0 && (
                    <div
                      className="stacked-segment-essential"
                      style={{
                        width: `${
                          Number(
                            (toBigIntMinor(data.totals.essentialMinor) *
                              10000n) /
                              toBigIntMinor(data.totals.totalExpenseMinor),
                          ) / 100
                        }%`,
                      }}
                    />
                  )}
                  {data.totals.luxuryMinor > 0 && (
                    <div
                      className="stacked-segment-luxury"
                      style={{
                        width: `${
                          Number(
                            (toBigIntMinor(data.totals.luxuryMinor) * 10000n) /
                              toBigIntMinor(data.totals.totalExpenseMinor),
                          ) / 100
                        }%`,
                      }}
                    />
                  )}
                  {data.totals.uncategorizedExpenseMinor > 0 && (
                    <div
                      className="stacked-segment-uncategorized"
                      style={{
                        width: `${
                          Number(
                            (toBigIntMinor(
                              data.totals.uncategorizedExpenseMinor,
                            ) *
                              10000n) /
                              toBigIntMinor(data.totals.totalExpenseMinor),
                          ) / 100
                        }%`,
                      }}
                    />
                  )}
                </div>

                <div className="legend-list">
                  <span className="legend-item">
                    <span
                      className="legend-swatch"
                      style={{ backgroundColor: "var(--accent-primary)" }}
                      aria-hidden="true"
                    />
                    <span>Essential ({data.totals.essentialSharePct}%)</span>
                  </span>
                  <span className="legend-item">
                    <span
                      className="legend-swatch"
                      style={{ backgroundColor: "var(--status-warning)" }}
                      aria-hidden="true"
                    />
                    <span>Luxury ({data.totals.luxurySharePct}%)</span>
                  </span>
                  {data.totals.uncategorizedExpenseMinor > 0 && (
                    <span className="legend-item">
                      <span
                        className="legend-swatch"
                        style={{ backgroundColor: "var(--ink-muted)" }}
                        aria-hidden="true"
                      />
                      <span>
                        Uncategorized ({derivedRatios.uncategorizedSharePct}%)
                      </span>
                    </span>
                  )}
                </div>

                <div
                  className="table-scroll"
                  style={{ marginTop: "var(--space-4)" }}
                >
                  <table className="ledger-table responsive-table">
                    <thead>
                      <tr>
                        <th scope="col">Classification</th>
                        <th scope="col" className="col-num">
                          Share
                        </th>
                        <th scope="col" className="col-num">
                          Amount ({currencyCode})
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr>
                        <td data-label="Classification">
                          <span className="badge badge-essential">
                            Essential
                          </span>
                          <div className="cell-sub">
                            Fixed obligations &amp; baseline living needs
                          </div>
                        </td>
                        <td data-label="Share" className="col-num">
                          {data.totals.essentialSharePct}%
                        </td>
                        <td
                          data-label={`Amount (${currencyCode})`}
                          className="col-num"
                        >
                          <strong>
                            {formatMinorToCurrency(
                              data.totals.essentialMinor,
                              currencyCode,
                            )}
                          </strong>
                        </td>
                      </tr>
                      <tr>
                        <td data-label="Classification">
                          <span className="badge badge-luxury">Luxury</span>
                          <div className="cell-sub">
                            Discretionary spending adjustable in What-If
                            scenarios
                          </div>
                        </td>
                        <td data-label="Share" className="col-num">
                          {data.totals.luxurySharePct}%
                        </td>
                        <td
                          data-label={`Amount (${currencyCode})`}
                          className="col-num"
                        >
                          <strong>
                            {formatMinorToCurrency(
                              data.totals.luxuryMinor,
                              currencyCode,
                            )}
                          </strong>
                        </td>
                      </tr>
                      <tr>
                        <td data-label="Classification">
                          <span className="badge">Uncategorized</span>
                          <div className="cell-sub">
                            Expenses awaiting category assignment
                          </div>
                        </td>
                        <td data-label="Share" className="col-num">
                          {derivedRatios.uncategorizedSharePct}%
                        </td>
                        <td
                          data-label={`Amount (${currencyCode})`}
                          className="col-num"
                        >
                          <strong>
                            {formatMinorToCurrency(
                              data.totals.uncategorizedExpenseMinor,
                              currencyCode,
                            )}
                          </strong>
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                {data.totals.uncategorizedExpenseMinor > 0 && (
                  <p
                    className="field-hint"
                    style={{ marginTop: "var(--space-3)" }}
                  >
                    Tip: Assign categories to uncategorized expenses in{" "}
                    <Link to="/transactions">Transactions</Link> so your
                    Essential vs. Luxury ratio reflects 100% of spending.
                  </p>
                )}
              </>
            )}
          </section>

          {/* 3. Category Breakdown Table */}
          <section
            className="surface"
            aria-labelledby="category-breakdown-heading"
          >
            <h2 id="category-breakdown-heading">
              Expense Breakdown by Category ({data.monthKey})
            </h2>

            {data.categories.length === 0 ? (
              <div
                className="empty-state"
                style={{ marginTop: "var(--space-3)" }}
              >
                <div className="empty-state-title">
                  No category expenses in {data.monthKey}
                </div>
                <p className="empty-state-body">
                  Categorized expense totals will appear here once transactions
                  are recorded.
                </p>
              </div>
            ) : (
              <div
                className="table-scroll"
                style={{ marginTop: "var(--space-4)" }}
              >
                <table className="ledger-table responsive-table">
                  <thead>
                    <tr>
                      <th scope="col">Category</th>
                      <th scope="col" className="col-num">
                        Spent ({currencyCode})
                      </th>
                      <th scope="col" className="col-num">
                        Cap ({currencyCode})
                      </th>
                      <th scope="col">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.categories.map((cat) => {
                      const statusBadge = formatBudgetStatusLabel(cat.status);
                      const sharePct =
                        data.totals.totalExpenseMinor > 0
                          ? Number(
                              (toBigIntMinor(cat.spentMinor) * 100n) /
                                toBigIntMinor(data.totals.totalExpenseMinor),
                            )
                          : 0;

                      return (
                        <tr key={cat.categoryId ?? "uncategorized"}>
                          <td data-label="Category">
                            <div className="cell-primary">
                              {cat.categoryName}
                            </div>
                            <div className="cell-meta-row">
                              {cat.spendingClass === "ESSENTIAL" && (
                                <span className="badge badge-essential">
                                  Essential
                                </span>
                              )}
                              {cat.spendingClass === "LUXURY" && (
                                <span className="badge badge-luxury">
                                  Luxury
                                </span>
                              )}
                              {cat.spendingClass === null && (
                                <span className="cell-sub">Unclassified</span>
                              )}
                              <span className="cell-sub tabular-nums">
                                {sharePct}% of spend
                              </span>
                            </div>
                          </td>
                          <td
                            data-label={`Spent (${currencyCode})`}
                            className="col-num"
                          >
                            <strong>
                              {formatMinorToCurrency(
                                cat.spentMinor,
                                currencyCode,
                              )}
                            </strong>
                          </td>
                          <td
                            data-label={`Cap (${currencyCode})`}
                            className="col-num text-secondary"
                          >
                            {cat.limitMinor !== null
                              ? formatMinorToCurrency(
                                  cat.limitMinor,
                                  currencyCode,
                                )
                              : "No cap"}
                          </td>
                          <td data-label="Status">
                            <span className={statusBadge.className}>
                              {statusBadge.label}
                            </span>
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
