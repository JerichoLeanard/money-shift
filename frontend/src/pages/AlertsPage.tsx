import { useCallback, useEffect, useMemo, useState } from "react";
import {
  alertsApi,
  type AlertDto,
  type AlertSeverity,
  type AlertType,
} from "../api/alerts.api";
import { ApiClientError } from "../api/client";

type AlertFilter = "ALL" | "UNREAD";

function formatAlertTypeLabel(type: AlertType): string {
  switch (type) {
    case "BUDGET_WARNING":
      return "Budget Warning";
    case "BUDGET_EXCEEDED":
      return "Budget Exceeded";
    case "NEGATIVE_RUNWAY":
      return "Runway Deficit";
    case "SYSTEM":
      return "System";
  }
}

function formatSeverityBadge(severity: AlertSeverity): string {
  switch (severity) {
    case "CRITICAL":
      return "badge badge-danger";
    case "WARNING":
      return "badge badge-warning";
    case "INFO":
      return "badge badge-info";
  }
}

export function AlertsPage() {
  const [alerts, setAlerts] = useState<AlertDto[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [filter, setFilter] = useState<AlertFilter>("ALL");
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const loadAlerts = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const res = await alertsApi.list();
      setAlerts(res.alerts);
      setUnreadCount(res.unreadCount);
    } catch (err: unknown) {
      setLoadError(
        err instanceof ApiClientError
          ? err.message
          : "Unable to load alerts right now.",
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAlerts();
  }, [loadAlerts]);

  const visibleAlerts = useMemo(() => {
    if (filter === "UNREAD") {
      return alerts.filter((a) => !a.is_read);
    }
    return alerts;
  }, [alerts, filter]);

  async function handleMarkRead(alertId: string) {
    setBusyId(alertId);
    setActionError(null);
    try {
      await alertsApi.markAsRead(alertId);
      setAlerts((prev) =>
        prev.map((a) => (a.id === alertId ? { ...a, is_read: true } : a)),
      );
      setUnreadCount((prev) => Math.max(0, prev - 1));
    } catch (err: unknown) {
      setActionError(
        err instanceof ApiClientError
          ? err.message
          : "Unable to mark alert as read.",
      );
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div>
      <header className="page-header">
        <div>
          <h1>Alerts</h1>
          <p className="page-subtitle">
            Budget threshold notifications and cashflow runway warnings.
          </p>
        </div>

        <div
          className="segmented-toggle"
          role="group"
          aria-label="Filter alerts"
        >
          <button
            type="button"
            className="segmented-btn"
            aria-pressed={filter === "ALL"}
            onClick={() => setFilter("ALL")}
          >
            All ({alerts.length})
          </button>
          <button
            type="button"
            className="segmented-btn"
            aria-pressed={filter === "UNREAD"}
            onClick={() => setFilter("UNREAD")}
          >
            Unread ({unreadCount})
          </button>
        </div>
      </header>

      {actionError && (
        <div
          className="banner banner-error"
          role="alert"
          style={{ marginBottom: "var(--space-4)" }}
        >
          {actionError}
        </div>
      )}

      {isLoading ? (
        <section className="surface">
          <p className="text-secondary" role="status" aria-live="polite">
            Loading alerts…
          </p>
        </section>
      ) : loadError ? (
        <section className="surface">
          <div className="banner banner-error" role="alert">
            <p>{loadError}</p>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              style={{ marginTop: "var(--space-3)" }}
              onClick={() => void loadAlerts()}
            >
              Retry
            </button>
          </div>
        </section>
      ) : visibleAlerts.length === 0 ? (
        <div className="empty-state">
          <div className="empty-state-title">
            {filter === "UNREAD" ? "No unread alerts" : "No alerts recorded"}
          </div>
          <p className="empty-state-body">
            {filter === "UNREAD"
              ? "You are completely caught up on budget and runway notifications."
              : "Threshold warnings appear automatically when a category reaches 80% or 100% of its monthly cap."}
          </p>
        </div>
      ) : (
        <ul className="alert-list">
          {visibleAlerts.map((alert) => (
            <li
              key={alert.id}
              className={`alert-item severity-${alert.severity.toLowerCase()}${
                alert.is_read ? "" : " is-unread"
              }`}
            >
              <div style={{ flex: "1 1 260px", minWidth: 0 }}>
                <div className="alert-meta">
                  <span className={formatSeverityBadge(alert.severity)}>
                    {alert.severity}
                  </span>
                  <span className="badge">
                    {formatAlertTypeLabel(alert.type)}
                  </span>
                  <span className="field-hint tabular-nums">
                    {new Date(alert.created_at).toLocaleDateString("en-US", {
                      month: "short",
                      day: "numeric",
                      year: "numeric",
                    })}
                  </span>
                </div>
                <p className="alert-message">{alert.message}</p>
              </div>

              <div>
                {alert.is_read ? (
                  <span className="field-hint">Read</span>
                ) : (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={busyId === alert.id}
                    onClick={() => void handleMarkRead(alert.id)}
                  >
                    {busyId === alert.id ? "Saving…" : "Mark read"}
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
