import { useCallback, useEffect, useState } from "react";
import { ApiClientError } from "../api/client";
import { insightsApi, type MonthlyInsightResponse } from "../api/insights.api";

interface AiAdvisorPanelProps {
  monthKey: string;
}

export function AiAdvisorPanel({ monthKey }: AiAdvisorPanelProps) {
  const [data, setData] = useState<MonthlyInsightResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadInsight = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await insightsApi.getMonthly(monthKey);
      setData(res);
    } catch (err: unknown) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : "Unable to load financial advisor insights right now.",
      );
    } finally {
      setIsLoading(false);
    }
  }, [monthKey]);

  useEffect(() => {
    void loadInsight();
  }, [loadInsight]);

  async function handleRefresh() {
    setIsRefreshing(true);
    setError(null);
    try {
      const res = await insightsApi.refreshMonthly(monthKey);
      setData(res);
    } catch (err: unknown) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : "Unable to refresh insight right now.",
      );
    } finally {
      setIsRefreshing(false);
    }
  }

  return (
    <section className="surface" aria-labelledby="ai-advisor-heading">
      <div className="section-header-row">
        <div>
          <div className="inline-actions">
            <h2 id="ai-advisor-heading">Financial Advisor (Layer 2)</h2>
            {data && (
              <span className="badge badge-info">
                {data.provider === "deterministic"
                  ? "Rule-Based Engine"
                  : `${data.provider.toUpperCase()} · ${data.model}`}
              </span>
            )}
          </div>
          <p className="page-subtitle">
            Synthesized strictly from anonymized {monthKey} aggregates and
            deterministic cashflow projections.
          </p>
        </div>

        <button
          type="button"
          className="btn btn-secondary btn-sm"
          disabled={isLoading || isRefreshing}
          onClick={() => void handleRefresh()}
        >
          {isRefreshing ? "Refreshing…" : "Refresh Insight"}
        </button>
      </div>

      {error && (
        <div
          className="banner banner-error"
          role="alert"
          style={{ marginBottom: "var(--space-4)" }}
        >
          {error}
        </div>
      )}

      {data?.notice && (
        <div
          className="banner banner-warning"
          role="status"
          style={{ marginBottom: "var(--space-4)" }}
        >
          {data.notice}
        </div>
      )}

      {isLoading && !data ? (
        <p className="text-secondary" role="status" aria-live="polite">
          Generating monthly advisory summary…
        </p>
      ) : data ? (
        <div className="section-stack" style={{ gap: "var(--space-4)" }}>
          <div className="overview-kpi-grid">
            <div className="detail-item">
              <div className="detail-label">
                1. Budget &amp; Spending Health
              </div>
              <p
                style={{
                  marginTop: "var(--space-2)",
                  fontSize: "var(--text-ui)",
                }}
              >
                {data.insight.budgetHealth}
              </p>
            </div>

            <div className="detail-item">
              <div className="detail-label">
                2. Income &amp; Growth Trajectory
              </div>
              <p
                style={{
                  marginTop: "var(--space-2)",
                  fontSize: "var(--text-ui)",
                }}
              >
                {data.insight.incomeTrajectory}
              </p>
            </div>

            <div className="detail-item">
              <div className="detail-label">
                3. Cashflow Forecast Interpretation
              </div>
              <p
                style={{
                  marginTop: "var(--space-2)",
                  fontSize: "var(--text-ui)",
                }}
              >
                {data.insight.forecastInterpretation}
              </p>
            </div>
          </div>

          <div className="detail-item">
            <div className="detail-label">4. Actionable Advice</div>
            <ul
              style={{
                margin: "var(--space-2) 0 0",
                paddingLeft: "var(--space-5)",
                display: "flex",
                flexDirection: "column",
                gap: "var(--space-1)",
                fontSize: "var(--text-ui)",
              }}
            >
              {data.insight.actionableAdvice.map((tip, idx) => (
                <li key={idx}>{tip}</li>
              ))}
            </ul>
          </div>

          <div
            className="inline-actions"
            style={{ justifyContent: "space-between" }}
          >
            <span className="field-hint">
              Privacy-first: zero raw transactions or merchant names are sent to
              external models.
            </span>
            <span className="field-hint tabular-nums">
              {data.cached ? "Cached" : "Fresh"} · Updated{" "}
              {new Date(data.updatedAt).toLocaleString()}
            </span>
          </div>
        </div>
      ) : null}
    </section>
  );
}
