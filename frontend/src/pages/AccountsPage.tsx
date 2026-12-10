import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  accountsApi,
  type AccountDto,
  type AccountType,
} from "../api/accounts.api";
import { ApiClientError } from "../api/client";
import { useAuth } from "../context/AuthContext";
import { formatMinorToCurrency, parseMajorToMinor } from "../utils/money";

const ACCOUNT_TYPES: { value: AccountType; label: string }[] = [
  { value: "CHECKING", label: "Checking" },
  { value: "SAVINGS", label: "Savings" },
  { value: "CASH", label: "Cash" },
  { value: "CREDIT", label: "Credit Card" },
];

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

  // Create account form state
  const [name, setName] = useState("");
  const [type, setType] = useState<AccountType>("CHECKING");
  const [openingBalanceInput, setOpeningBalanceInput] = useState("0.00");
  const [isLiquid, setIsLiquid] = useState(true);
  const [createFieldErrors, setCreateFieldErrors] = useState<
    Record<string, string>
  >({});
  const [createError, setCreateError] = useState<string | null>(null);
  const [createSuccess, setCreateSuccess] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);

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

  function handleTypeChange(nextType: AccountType) {
    setType(nextType);
    // Match backend default: Credit accounts default to non-liquid unless user opts in
    setIsLiquid(nextType !== "CREDIT");
  }

  async function handleCreateSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCreateError(null);
    setCreateSuccess(null);

    const nextErrors: Record<string, string> = {};
    const trimmedName = name.trim();
    if (!trimmedName) {
      nextErrors.name = "Account name is required.";
    }

    const parsed = parseMajorToMinor(openingBalanceInput, {
      allowNegative: type === "CREDIT",
      allowZero: true,
    });
    if (!parsed.ok) {
      nextErrors.openingBalance = parsed.error;
    }

    if (Object.keys(nextErrors).length > 0 || !parsed.ok) {
      setCreateFieldErrors(nextErrors);
      return;
    }

    setCreateFieldErrors({});
    setIsCreating(true);

    try {
      await accountsApi.create({
        name: trimmedName,
        type,
        openingBalanceMinor: parsed.minor,
        isLiquid,
      });
      setName("");
      setType("CHECKING");
      setOpeningBalanceInput("0.00");
      setIsLiquid(true);
      setCreateSuccess(`Account "${trimmedName}" created.`);
      await loadAccounts();
    } catch (err: unknown) {
      if (err instanceof ApiClientError) {
        setCreateError(err.message);
      } else {
        setCreateError("Unable to create account right now.");
      }
    } finally {
      setIsCreating(false);
    }
  }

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
            Track liquid cash reserves, credit liabilities, and exact minor-unit
            balances.
          </p>
        </div>
      </header>

      <div className="section-stack">
        {/* Accounts Ledger Section */}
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
                Create a checking, savings, cash, or credit account below to
                begin recording transactions and forecasting cash runway.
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

              <div className="table-scroll">
                <table className="ledger-table">
                  <thead>
                    <tr>
                      <th scope="col">Account Name</th>
                      <th scope="col">Type</th>
                      <th scope="col">Liquidity</th>
                      <th scope="col" className="col-num">
                        Opening ({currencyCode})
                      </th>
                      <th scope="col" className="col-num">
                        Current Balance ({currencyCode})
                      </th>
                      <th scope="col">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {accounts.map((account) => {
                      const isEditing = editingId === account.id;
                      return (
                        <tr key={account.id}>
                          <td>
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
                              <strong>{account.name}</strong>
                            )}
                          </td>
                          <td>{formatAccountType(account.type)}</td>
                          <td>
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
                                <span>Include in liquid balance</span>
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
                          <td className="col-num text-secondary">
                            {formatMinorToCurrency(
                              account.opening_balance_minor,
                              currencyCode,
                            )}
                          </td>
                          <td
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
                          <td>
                            {isEditing ? (
                              <div className="inline-actions">
                                <button
                                  type="button"
                                  className="btn btn-primary btn-sm"
                                  disabled={isSavingEdit}
                                  onClick={() =>
                                    void handleSaveEdit(account.id)
                                  }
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
              </div>
              <p className="field-hint" style={{ marginTop: "var(--space-3)" }}>
                Account balances update automatically when transactions or
                transfers are recorded and cannot be overwritten directly.
              </p>
            </>
          )}
        </section>

        {/* Create Account Section */}
        <section className="surface" aria-labelledby="create-account-heading">
          <h2 id="create-account-heading">Add Account</h2>
          <p
            className="page-subtitle"
            style={{ marginBottom: "var(--space-4)" }}
          >
            Enter amounts in major units ({currencyCode}) with up to 2 decimal
            places.
          </p>

          {createSuccess && (
            <div
              className="banner banner-success"
              role="status"
              style={{ marginBottom: "var(--space-4)" }}
            >
              {createSuccess}
            </div>
          )}

          {createError && (
            <div
              className="banner banner-error"
              role="alert"
              style={{ marginBottom: "var(--space-4)" }}
            >
              {createError}
            </div>
          )}

          <form onSubmit={handleCreateSubmit} noValidate>
            <div className="form-grid">
              <div className="field">
                <label htmlFor="account-name" className="field-label">
                  Account name
                </label>
                <input
                  id="account-name"
                  type="text"
                  className="field-input"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  disabled={isCreating}
                  aria-invalid={Boolean(createFieldErrors.name)}
                  aria-describedby={
                    createFieldErrors.name ? "account-name-error" : undefined
                  }
                  placeholder="e.g., BPI Payroll or Emergency Fund"
                  required
                />
                {createFieldErrors.name && (
                  <span id="account-name-error" className="field-error">
                    {createFieldErrors.name}
                  </span>
                )}
              </div>

              <div className="field">
                <label htmlFor="account-type" className="field-label">
                  Account type
                </label>
                <select
                  id="account-type"
                  className="field-select"
                  value={type}
                  onChange={(e) =>
                    handleTypeChange(e.target.value as AccountType)
                  }
                  disabled={isCreating}
                >
                  {ACCOUNT_TYPES.map((t) => (
                    <option key={t.value} value={t.value}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="field">
                <label htmlFor="account-opening" className="field-label">
                  Opening balance ({currencyCode})
                </label>
                <input
                  id="account-opening"
                  type="text"
                  inputMode="decimal"
                  className="field-input tabular-nums"
                  value={openingBalanceInput}
                  onChange={(e) => setOpeningBalanceInput(e.target.value)}
                  disabled={isCreating}
                  aria-invalid={Boolean(createFieldErrors.openingBalance)}
                  aria-describedby="account-opening-hint account-opening-error"
                  placeholder="0.00"
                  required
                />
                <span id="account-opening-hint" className="field-hint">
                  {type === "CREDIT"
                    ? "Use a negative value (e.g., -5000.00) for existing card balance."
                    : "Non-negative amount with up to 2 decimals."}
                </span>
                {createFieldErrors.openingBalance && (
                  <span id="account-opening-error" className="field-error">
                    {createFieldErrors.openingBalance}
                  </span>
                )}
              </div>
            </div>

            <div
              className="inline-actions"
              style={{
                justifyContent: "space-between",
                marginTop: "var(--space-4)",
              }}
            >
              <label
                className="inline-actions"
                style={{ fontSize: "var(--text-ui)" }}
              >
                <input
                  type="checkbox"
                  checked={isLiquid}
                  onChange={(e) => setIsLiquid(e.target.checked)}
                  disabled={isCreating}
                />
                <span>
                  Include in Available Liquid Balance (used for cashflow runway)
                </span>
              </label>

              <button
                type="submit"
                className="btn btn-primary"
                disabled={isCreating}
              >
                {isCreating ? "Creating account…" : "Create account"}
              </button>
            </div>
          </form>
        </section>
      </div>
    </div>
  );
}
