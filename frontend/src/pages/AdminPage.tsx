import { useCallback, useEffect, useState } from "react";
import { adminApi, type AdminDashboardResponse } from "../api/admin.api";
import { ApiClientError } from "../api/client";
import { useAuth } from "../context/AuthContext";

export function AdminPage() {
  const { user: currentUser } = useAuth();
  const [data, setData] = useState<AdminDashboardResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyUserId, setBusyUserId] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await adminApi.getDashboard();
      setData(res);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : "Unable to load platform administration data.",
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  async function handleToggleStatus(userId: string, nextActive: boolean) {
    setBusyUserId(userId);
    setError(null);
    try {
      await adminApi.updateUserStatus(userId, nextActive);
      await loadDashboard();
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : "Failed to update user account status.",
      );
    } finally {
      setBusyUserId(null);
    }
  }

  return (
    <div>
      <header className="page-header">
        <div>
          <h1>Platform Administration</h1>
          <p className="page-subtitle">
            System health metrics, user supervision, and account access control.
          </p>
        </div>
        <button
          type="button"
          className="btn btn-secondary"
          disabled={isLoading}
          onClick={() => void loadDashboard()}
        >
          {isLoading ? "Refreshing…" : "Refresh"}
        </button>
      </header>

      {error && (
        <div
          className="banner banner-error"
          role="alert"
          style={{ marginBottom: "var(--space-4)" }}
        >
          {error}
        </div>
      )}

      {isLoading && !data ? (
        <section className="surface">
          <p className="text-secondary" role="status" aria-live="polite">
            Loading platform metrics…
          </p>
        </section>
      ) : data ? (
        <div className="section-stack">
          <section className="surface" aria-labelledby="admin-stats-heading">
            <h2 id="admin-stats-heading">System Health</h2>
            <div
              className="metric-strip kpi-grid-2x2"
              style={{ marginTop: "var(--space-3)" }}
            >
              <div className="metric-cell">
                <div className="metric-cell-label">Users</div>
                <div className="metric-cell-value tabular-nums">
                  {data.stats.totalUsers}
                </div>
                <div className="metric-cell-note">
                  {data.stats.activeUsers} active · {data.stats.adminUsers}{" "}
                  admin
                </div>
              </div>
              <div className="metric-cell">
                <div className="metric-cell-label">Ledger Volume</div>
                <div className="metric-cell-value tabular-nums">
                  {data.stats.totalTransactions}
                </div>
                <div className="metric-cell-note">
                  Across {data.stats.totalAccounts} wallets
                </div>
              </div>
              <div className="metric-cell">
                <div className="metric-cell-label">Active Recurring</div>
                <div className="metric-cell-value tabular-nums">
                  {data.stats.activeRecurringRules}
                </div>
                <div className="metric-cell-note">
                  {data.stats.unreadAlerts} unread alerts
                </div>
              </div>
              <div className="metric-cell">
                <div className="metric-cell-label">Insights Cached</div>
                <div className="metric-cell-value tabular-nums">
                  {data.stats.aiInsightsGenerated}
                </div>
                <div className="metric-cell-note">Advisor quota</div>
              </div>
            </div>
          </section>

          <section
            className="surface surface-mobile-flat"
            aria-labelledby="admin-users-heading"
          >
            <h2 id="admin-users-heading">User Directory</h2>
            <p
              className="page-subtitle"
              style={{ marginBottom: "var(--space-3)" }}
            >
              Passwords and raw ledger entries remain isolated and are never
              exposed.
            </p>

            {/* Desktop Table */}
            <div className="desktop-only">
              <table className="ledger-table">
                <thead>
                  <tr>
                    <th scope="col">User</th>
                    <th scope="col">Status</th>
                    <th scope="col" className="col-num">
                      Activity
                    </th>
                    <th scope="col" className="col-num">
                      Action
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {data.users.map((u) => {
                    const isSelf = u.id === currentUser?.id;
                    return (
                      <tr key={u.id}>
                        <td>
                          <div className="cell-primary">{u.email}</div>
                          <div className="cell-sub">
                            {u.role} · {u.currency_code} · Joined{" "}
                            {u.created_at.slice(0, 10)}
                          </div>
                        </td>
                        <td>
                          <span
                            className={
                              u.is_active
                                ? "badge badge-essential"
                                : "badge badge-danger"
                            }
                          >
                            {u.is_active ? "Active" : "Suspended"}
                          </span>
                        </td>
                        <td className="col-num tabular-nums">
                          <div>{u.transaction_count} txns</div>
                          <div className="cell-sub">
                            {u.account_count} wallets ·{" "}
                            {u.active_recurring_count} rules
                          </div>
                        </td>
                        <td className="col-num">
                          {isSelf ? (
                            <span className="text-muted">Current admin</span>
                          ) : (
                            <button
                              type="button"
                              className={
                                u.is_active
                                  ? "btn btn-secondary btn-sm"
                                  : "btn btn-primary btn-sm"
                              }
                              disabled={busyUserId === u.id}
                              onClick={() =>
                                void handleToggleStatus(u.id, !u.is_active)
                              }
                            >
                              {busyUserId === u.id
                                ? "Saving…"
                                : u.is_active
                                  ? "Suspend"
                                  : "Reactivate"}
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Dedicated Mobile User Cards */}
            <div className="mobile-only card-list">
              {data.users.map((u) => {
                const isSelf = u.id === currentUser?.id;
                return (
                  <article key={u.id} className="data-card">
                    <div className="data-card-top">
                      <div className="data-card-title">{u.email}</div>
                      <span
                        className={
                          u.is_active
                            ? "badge badge-essential"
                            : "badge badge-danger"
                        }
                      >
                        {u.is_active ? "Active" : "Suspended"}
                      </span>
                    </div>

                    <div className="data-card-meta">
                      <span>{u.role}</span>
                      <span>·</span>
                      <span>{u.currency_code}</span>
                      <span>·</span>
                      <span className="tabular-nums">
                        {u.transaction_count} txns · {u.account_count} wallets ·{" "}
                        {u.active_recurring_count} rules
                      </span>
                    </div>

                    <div className="data-card-actions">
                      {isSelf ? (
                        <span className="field-hint">Current admin</span>
                      ) : (
                        <button
                          type="button"
                          className={
                            u.is_active
                              ? "btn btn-secondary btn-sm"
                              : "btn btn-primary btn-sm"
                          }
                          disabled={busyUserId === u.id}
                          onClick={() =>
                            void handleToggleStatus(u.id, !u.is_active)
                          }
                        >
                          {busyUserId === u.id
                            ? "Saving…"
                            : u.is_active
                              ? "Suspend"
                              : "Reactivate"}
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        </div>
      ) : null}
    </div>
  );
}
