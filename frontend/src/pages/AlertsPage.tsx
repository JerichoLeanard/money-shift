import { useCallback, useEffect, useMemo, useState } from "react";
import {
  alertsApi,
  type AlertDto,
  type AlertSeverity,
  type AlertType,
} from "../api/alerts.api";
import { ApiClientError } from "../api/client";

type AlertFilter = "all" | "unread";

function formatSeverityLabel(severity: AlertSeverity): {
  label: string;
  badgeClass: string;
  itemClass: string;
} {
  switch (severity) {
    case "CRITICAL":
      return {
        label: "Critical",
        badgeClass: "badge badge-danger",
        itemClass: "severity-critical",
      };
    case "WARNING":
      return {
        label: "Warning",
        badgeClass: "badge badge-warning",
        itemClass: "severity-warning",
      };
    case "INFO":
      return {
        label: "Informational",
        badgeClass: "badge badge-info",
        itemClass: "severity-info",
      };
  }
}

function formatAlertTypeLabel(type: AlertType): string {
  switch (type) {
    case "BUDGET_EXCEEDED":
      return "Budget Exceeded";
    case "BUDGET_WARNING":
      return "Budget Threshold (80%+)";
    case "NEGATIVE_RUNWAY":
      return "Negative Cash Runway";
    case "SYSTEM":
      return "System Notice";
  }
}

function formatAlertTimestamp(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) {
    return iso;
  }
  return parsed.toLocaleString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function AlertsPage() {
  const [alerts, setAlerts] = useState<AlertDto[]>([]);
  const [unreadCount, setUnreadCount] = useState<number>(0);
  const [filter, setFilter] = useState<AlertFilter>("all");
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [markingId, setMarkingId] = useState<string | null>(null);

  const loadAlerts = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const res = await alertsApi.list();
      setAlerts(res.alerts);
      setUnreadCount(res.unreadCount);
    } catch (err: unknown) {
      if (err instanceof ApiClientError) {
        setLoadError(err.message);
      } else {
        setLoadError("Unable to load alerts right now.");
      }
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAlerts();
  }, [loadAlerts]);

  const visibleAlerts = useMemo(
    () => (filter === "unread" ? alerts.filter((a) => !a.is_read) : alerts),
    [alerts, filter],
  );

  async function handleMarkAsRead(alertId: string) {
    setActionError(null);
    setMarkingId(alertId);

    try {
      const res = await alertsApi.markAsRead(alertId);
      setAlerts((prev) =>
        prev.map((item) => (item.id === alertId ? res.alert : item)),
      );
      setUnreadCount((prev) => Math.max(0, prev - 1));
    } catch (err: unknown) {
      if (err instanceof ApiClientError) {
        setActionError(err.message);
      } else {
        setActionError("Unable to mark alert as read.");
      }
    } finally {
      setMarkingId(null);
    }
  }

  return (
    <div>
      <header className="page-header">
        <div>
          <h1>Alerts</h1>
          <p className="page-subtitle">
            Automated budget threshold notifications and cashflow runway
            warnings.
          </p>
        </div>

        <div className="inline-actions" role="group" aria-label="Filter alerts">
          <button
            type="button"
            className="subnav-tab"
            aria-selected={filter === "all"}
            onClick={() => setFilter("all")}
          >
            All ({alerts.length})
          </button>
          <button
            type="button"
            className="subnav-tab"
            aria-selected={filter === "unread"}
            onClick={() => setFilter("unread")}
          >
            Unread ({unreadCount})
          </button>
        </div>
      </header>

      <section className="surface" aria-labelledby="alerts-feed-heading">
        <div className="section-header-row">
          <div>
            <h2 id="alerts-feed-heading">Alert Feed</h2>
            <p className="page-subtitle">
              Duplicate alerts for the same monthly threshold event are
              deduplicated automatically.
            </p>
          </div>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={isLoading}
            onClick={() => void loadAlerts()}
          >
            Refresh
          </button>
        </div>

        {actionError && (
          <div
            className="banner banner-error"
            role="alert"
            style={{ marginBottom: "var(--space-4)" }}
          >
            {actionError}
          </div>
        )}

        {isLoading && (
          <p className="text-secondary" role="status" aria-live="polite">
            Loading alerts…
          </p>
        )}

        {!isLoading && loadError && (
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
        )}

        {!isLoading && !loadError && visibleAlerts.length === 0 && (
          <div className="empty-state">
            <div className="empty-state-title">
              {filter === "unread"
                ? "No unread alerts"
                : "No alerts recorded yet"}
            </div>
            <p className="empty-state-body">
              {filter === "unread"
                ? "All threshold warnings have been reviewed. Switch to All to inspect acknowledged alerts."
                : "Alerts appear automatically when category spending reaches 80% or exceeds 100% of a monthly budget cap."}
            </p>
          </div>
        )}

        {!isLoading && !loadError && visibleAlerts.length > 0 && (
          <ul className="alert-list">
            {visibleAlerts.map((alert) => {
              const sev = formatSeverityLabel(alert.severity);
              return (
                <li
                  key={alert.id}
                  className={
                    alert.is_read
                      ? `alert-item ${sev.itemClass}`
                      : `alert-item is-unread ${sev.itemClass}`
                  }
                >
                  <div style={{ flex: 1, minWidth: "240px" }}>
                    <div className="alert-meta">
                      <span className={sev.badgeClass}>{sev.label}</span>
                      <span className="badge">
                        {formatAlertTypeLabel(alert.type)}
                      </span>
                      <span className="field-hint tabular-nums">
                        {formatAlertTimestamp(alert.created_at)}
                      </span>
                      <span className="field-hint">
                        {alert.is_read ? "• Reviewed" : "• Unread"}
                      </span>
                    </div>

                    <p className="alert-message">
                      {alert.is_read ? (
                        alert.message
                      ) : (
                        <strong>{alert.message}</strong>
                      )}
                    </p>
                  </div>

                  {!alert.is_read && (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={markingId === alert.id}
                      onClick={() => void handleMarkAsRead(alert.id)}
                    >
                      {markingId === alert.id ? "Marking…" : "Mark as read"}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
