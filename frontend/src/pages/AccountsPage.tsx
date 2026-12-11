import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  accountsApi,
  type AccountDto,
  type AccountType,
} from "../api/accounts.api";
import { ApiClientError } from "../api/client";
import { useAuth } from "../context/AuthContext";
import { formatMinorToCurrency } from "../utils/money";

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

export function AccountsPage() {
  const { user } = useAuth();
  const currencyCode = user?.currency_code ?? "PHP";

  const [accounts, setAccounts] = useState<AccountDto[]>([]);
  const [liquidBalanceMinor, setLiquidBalanceMinor] = useState<number>(0);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Inline edit state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editIsLiquid, setEditIsLiquid] = useState(true);
  const [editError, setEditError] = useState<string | null>(null);
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  const loadAccounts = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const data = await accountsApi.list();
      setAccounts(data.accounts);
      setLiquidBalanceMinor(data.liquidBalanceMinor);
    } catch (err: unknown) {
      if (err instanceof ApiClientError) {
        setLoadError(err.message);
      } else {
        setLoadError("Unable to load accounts right now.");
      }
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAccounts();
  }, [loadAccounts]);

  function startEditing(account: AccountDto) {
    setEditingId(account.id);
    setEditName(account.name);
    setEditIsLiquid(account.is_liquid);
    setEditError(null);
  }

  function cancelEditing() {
    setEditingId(null);
    setEditError(null);
  }

  async function handleSaveEdit(accountId: string) {
    const trimmedName = editName.trim();
    if (!trimmedName) {
      setEditError("Account name cannot be empty.");
      return;
    }

    setIsSavingEdit(true);
    setEditError(null);

    try {
      await accountsApi.update(accountId, {
        name: trimmedName,
        isLiquid: editIsLiquid,
      });
      setEditingId(null);
      await loadAccounts();
    } catch (err: unknown) {
      if (err instanceof ApiClientError) {
        setEditError(err.message);
      } else {
        setEditError("Unable to save account changes.");
      }
    } finally {
      setIsSavingEdit(false);
    }
  }

  return (
    <div>
      <header className="page-header">
        <div>
          <h1>Accounts</h1>
          <p className="page-subtitle">
            Audit liquid cash reserves, credit liabilities, and exact minor-unit
            balances.
          </p>
        </div>
        <Link to="/settings#wallet-management" className="btn btn-secondary">
          Add wallet in Settings
        </Link>
      </header>

      <div className="section-stack">
        <section className="surface" aria-labelledby="accounts-ledger-heading">
          <div className="section-header-row">
            <div>
              <h2 id="accounts-ledger-heading">Account Balances</h2>
              <p className="page-subtitle">
                Available liquid balance sums accounts marked as liquid cash.
              </p>
            </div>

            {!isLoading && !loadError && (
              <div style={{ textAlign: "right" }}>
                <div className="field-hint">
                  Available Liquid Balance ({currencyCode})
                </div>
                <div
                  className={
                    liquidBalanceMinor < 0
                      ? "money-balance money-negative"
                      : "money-balance"
                  }
                >
                  {formatMinorToCurrency(liquidBalanceMinor, currencyCode)}
                </div>
              </div>
            )}
          </div>

          {isLoading && (
            <p className="text-secondary" role="status" aria-live="polite">
              Loading accounts…
            </p>
          )}

          {!isLoading && loadError && (
            <div className="banner banner-error" role="alert">
              <p>{loadError}</p>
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

          {!isLoading && !loadError && accounts.length === 0 && (
            <div className="empty-state">
              <div className="empty-state-title">No accounts recorded yet</div>
              <p className="empty-state-body">
                Add your first checking, savings, cash, or credit wallet in{" "}
                <Link to="/settings#wallet-management">Settings</Link> to begin
                recording transactions and forecasting cash runway.
              </p>
            </div>
          )}

          {!isLoading && !loadError && accounts.length > 0 && (
            <>
              {editError && (
                <div
                  className="banner banner-error"
                  role="alert"
                  style={{ marginBottom: "var(--space-4)" }}
                >
                  {editError}
                </div>
              )}

              <table className="ledger-table responsive-table">
                <thead>
                  <tr>
                    <th scope="col">Account</th>
                    <th scope="col">Liquidity</th>
                    <th scope="col" className="col-num">
                      Opening ({currencyCode})
                    </th>
                    <th scope="col" className="col-num">
                      Current ({currencyCode})
                    </th>
                    <th scope="col" className="col-num">
                      Action
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {accounts.map((account) => {
                    const isEditing = editingId === account.id;
                    return (
                      <tr key={account.id}>
                        <td data-label="Account">
                          {isEditing ? (
                            <input
                              type="text"
                              className="field-input"
                              aria-label={`Edit name for ${account.name}`}
                              value={editName}
                              onChange={(e) => setEditName(e.target.value)}
                              disabled={isSavingEdit}
                            />
                          ) : (
                            <div>
                              <div className="cell-primary">{account.name}</div>
                              <div className="cell-sub">
                                {formatAccountType(account.type)}
                              </div>
                            </div>
                          )}
                        </td>
                        <td data-label="Liquidity">
                          {isEditing ? (
                            <label
                              className="inline-actions"
                              style={{ fontSize: "var(--text-label)" }}
                            >
                              <input
                                type="checkbox"
                                checked={editIsLiquid}
                                onChange={(e) =>
                                  setEditIsLiquid(e.target.checked)
                                }
                                disabled={isSavingEdit}
                              />
                              <span>Liquid cash</span>
                            </label>
                          ) : (
                            <span
                              className={
                                account.is_liquid
                                  ? "badge badge-essential"
                                  : "badge"
                              }
                            >
                              {account.is_liquid ? "Liquid" : "Non-liquid"}
                            </span>
                          )}
                        </td>
                        <td
                          data-label={`Opening (${currencyCode})`}
                          className="col-num text-secondary"
                        >
                          {formatMinorToCurrency(
                            account.opening_balance_minor,
                            currencyCode,
                          )}
                        </td>
                        <td
                          data-label={`Current (${currencyCode})`}
                          className={
                            account.current_balance_minor < 0
                              ? "col-num money-negative"
                              : "col-num"
                          }
                        >
                          <strong>
                            {formatMinorToCurrency(
                              account.current_balance_minor,
                              currencyCode,
                            )}
                          </strong>
                        </td>
                        <td data-label="Action" className="col-num">
                          {isEditing ? (
                            <div
                              className="inline-actions"
                              style={{ justifyContent: "flex-end" }}
                            >
                              <button
                                type="button"
                                className="btn btn-primary btn-sm"
                                disabled={isSavingEdit}
                                onClick={() => void handleSaveEdit(account.id)}
                              >
                                {isSavingEdit ? "Saving…" : "Save"}
                              </button>
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                disabled={isSavingEdit}
                                onClick={cancelEditing}
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => startEditing(account)}
                            >
                              Edit
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>

              <p className="field-hint" style={{ marginTop: "var(--space-3)" }}>
                Account balances update automatically when transactions or
                transfers are recorded and cannot be overwritten directly.
              </p>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
