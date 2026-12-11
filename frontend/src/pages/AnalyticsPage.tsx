import { useCallback, useEffect, useState } from "react";
import { budgetsApi, type MonthlyAnalyticsResponse } from "../api/budgets.api";
import { ApiClientError } from "../api/client";
import { AiAdvisorPanel } from "../components/AiAdvisorPanel";
import { useAuth } from "../context/AuthContext";
import { formatMinorToCurrency } from "../utils/money";

function getCurrentMonthKey(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

export function AnalyticsPage() {
  const { user } = useAuth();
  const currencyCode = user?.currency_code ?? "PHP";

  const [monthKey, setMonthKey] = useState(getCurrentMonthKey);
  const [data, setData] = useState<MonthlyAnalyticsResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadAnalytics = useCallback(async (targetMonth: string) => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await budgetsApi.getMonthlyAnalytics(targetMonth);
      setData(res);
    } catch (err: unknown) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : "Unable to load monthly analytics right now.",
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAnalytics(monthKey);
  }, [monthKey, loadAnalytics]);

  const savingsRatePct =
    data && data.totals.incomeMinor > 0
      ? Math.round(
          (data.totals.netSavingsMinor / data.totals.incomeMinor) * 100,
        )
      : null;

  return (
    <div>
      <header className="page-header">
        <div>
          <h1>Analytics</h1>
          <p className="page-subtitle">
            Monthly savings rate, Essential vs. Luxury mix, and category
            insights.
          </p>
        </div>

        <div className="inline-actions">
          <label htmlFor="analytics-month" className="sr-only">
            Analytics month
          </label>
          <input
            id="analytics-month"
            type="month"
            className="field-input tabular-nums"
            style={{ width: "auto" }}
            value={monthKey}
            onChange={(e) => {
              if (e.target.value) setMonthKey(e.target.value);
            }}
          />
        </div>
      </header>

      <div className="section-stack">
        {isLoading && (
          <div className="bento-card">
            <p className="text-secondary" role="status" aria-live="polite">
              Loading analytics for {monthKey}…
            </p>
          </div>
        )}

        {!isLoading && error && (
          <div className="banner banner-error" role="alert">
            <p>{error}</p>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              style={{ marginTop: "var(--space-3)" }}
              onClick={() => void loadAnalytics(monthKey)}
            >
              Retry
            </button>
          </div>
        )}

        {!isLoading && !error && data && (
          <>
            {/* 1. Hero Net Savings Card */}
            <section
              className="bento-hero bento-hero-teal"
              aria-label="Monthly net savings"
            >
              <div
                className="inline-actions"
                style={{ justifyContent: "space-between" }}
              >
                <span className="bento-kicker">{monthKey} NET SAVINGS</span>
                {savingsRatePct !== null && (
                  <span className="badge badge-essential">
                    {savingsRatePct}% savings rate
                  </span>
                )}
              </div>

              <div
                className={
                  data.totals.netSavingsMinor < 0
                    ? "bento-hero-value money-negative"
                    : "bento-hero-value money-positive"
                }
              >
                {formatMinorToCurrency(
                  data.totals.netSavingsMinor,
                  currencyCode,
                  { showPlusSign: true },
                )}
              </div>

              <p className="bento-hero-caption tabular-nums">
                Income{" "}
                <strong className="money-positive">
                  {formatMinorToCurrency(data.totals.incomeMinor, currencyCode)}
                </strong>{" "}
                · Expenses{" "}
                <strong className="money-negative">
                  {formatMinorToCurrency(
                    data.totals.totalExpenseMinor,
                    currencyCode,
                  )}
                </strong>
                {data.totals.expenseMomChangePct !== null && (
                  <>
                    {" "}
                    · {data.totals.expenseMomChangePct > 0 ? "+" : ""}
                    {data.totals.expenseMomChangePct}% vs prior month
                  </>
                )}
              </p>
            </section>

            {/* 2. Asymmetric 60/40 Essential vs Luxury Breakdown */}
            <section className="bento-asymmetric" aria-label="Spending mix">
              <article className="bento-card">
                <div className="bento-kicker">ESSENTIAL VS. LUXURY MIX</div>
                <p
                  style={{
                    marginTop: "var(--space-3)",
                    fontSize: "var(--text-body)",
                    color: "var(--ink-secondary)",
                  }}
                >
                  <strong>{data.totals.essentialSharePct}%</strong> of spending
                  went to <strong>Essential</strong> needs (
                  {formatMinorToCurrency(
                    data.totals.essentialMinor,
                    currencyCode,
                  )}
                  ) and <strong>{data.totals.luxurySharePct}%</strong> to{" "}
                  <strong>Luxury</strong> wants (
                  {formatMinorToCurrency(data.totals.luxuryMinor, currencyCode)}
                  ).
                </p>

                <div
                  className="stacked-bar"
                  style={{ marginTop: "var(--space-4)" }}
                  aria-label="Essential vs Luxury proportional bar"
                >
                  <div
                    className="stacked-segment-essential"
                    style={{ width: `${data.totals.essentialSharePct}%` }}
                  />
                  <div
                    className="stacked-segment-luxury"
                    style={{ width: `${data.totals.luxurySharePct}%` }}
                  />
                </div>
              </article>

              <article className="bento-card">
                <div className="bento-kicker">BREAKDOWN</div>
                <div className="kv-list">
                  <div className="kv-row">
                    <span className="kv-label">Essential</span>
                    <span className="kv-value money-nowrap">
                      {formatMinorToCurrency(
                        data.totals.essentialMinor,
                        currencyCode,
                      )}
                    </span>
                  </div>
                  <div className="kv-row">
                    <span className="kv-label">Luxury</span>
                    <span className="kv-value money-nowrap">
                      {formatMinorToCurrency(
                        data.totals.luxuryMinor,
                        currencyCode,
                      )}
                    </span>
                  </div>
                  <div className="kv-row">
                    <span className="kv-label">Uncategorized</span>
                    <span className="kv-value money-nowrap">
                      {formatMinorToCurrency(
                        data.totals.uncategorizedExpenseMinor,
                        currencyCode,
                      )}
                    </span>
                  </div>
                </div>
              </article>
            </section>

            {/* 3. Financial Advisor Bento Card */}
            <AiAdvisorPanel monthKey={monthKey} />

            {/* 4. Category Breakdown Bento Card */}
            <section
              className="bento-card"
              aria-labelledby="analytics-categories-heading"
            >
              <div className="bento-kicker">SPENDING BY CATEGORY</div>
              <h2
                id="analytics-categories-heading"
                style={{ marginBottom: "var(--space-3)" }}
              >
                Category Breakdown
              </h2>

              {data.categories.length === 0 ? (
                <div className="empty-state">
                  <div className="empty-state-title">
                    No expenses recorded for {monthKey}
                  </div>
                  <p className="empty-state-body">
                    Record expenses in Transactions to populate category
                    breakdowns.
                  </p>
                </div>
              ) : (
                <div className="kv-list">
                  {data.categories.map((cat) => (
                    <div
                      key={cat.categoryId ?? cat.categoryName}
                      className="kv-row"
                    >
                      <div className="inline-actions">
                        <span style={{ fontWeight: 600 }}>
                          {cat.categoryName}
                        </span>
                        {cat.spendingClass === "ESSENTIAL" && (
                          <span className="badge badge-essential">
                            Essential
                          </span>
                        )}
                        {cat.spendingClass === "LUXURY" && (
                          <span className="badge badge-luxury">Luxury</span>
                        )}
                      </div>
                      <span className="kv-value money-nowrap">
                        {formatMinorToCurrency(cat.spentMinor, currencyCode)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </div>
  );
}
