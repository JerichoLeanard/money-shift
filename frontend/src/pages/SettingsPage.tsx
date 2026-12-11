import { useEffect, useState, type FormEvent } from "react";
import { Link, useLocation } from "react-router-dom";
import { accountsApi, type AccountType } from "../api/accounts.api";
import { ApiClientError } from "../api/client";
import { useAuth } from "../context/AuthContext";
import { parseMajorToMinor } from "../utils/money";

const CURRENCY_OPTIONS = [
  { code: "PHP", label: "PHP — Philippine Peso (₱)" },
  { code: "USD", label: "USD — US Dollar ($)" },
  { code: "EUR", label: "EUR — Euro (€)" },
  { code: "GBP", label: "GBP — British Pound (£)" },
  { code: "SGD", label: "SGD — Singapore Dollar (S$)" },
  { code: "JPY", label: "JPY — Japanese Yen (¥)" },
];

const ACCOUNT_TYPES: { value: AccountType; label: string }[] = [
  { value: "CHECKING", label: "Checking" },
  { value: "SAVINGS", label: "Savings" },
  { value: "CASH", label: "Cash" },
  { value: "CREDIT", label: "Credit Card" },
];

export function SettingsPage() {
  const { user, updateCurrency } = useAuth();
  const location = useLocation();
  const currencyCode = user?.currency_code ?? "PHP";

  // Currency preference state
  const [selectedCurrency, setSelectedCurrency] = useState(currencyCode);
  const [savingCurrency, setSavingCurrency] = useState(false);
  const [currencyStatus, setCurrencyStatus] = useState<string | null>(null);
  const [currencyError, setCurrencyError] = useState<string | null>(null);

  // Collapsible Add Wallet state (auto-open if navigated via #wallet-management)
  const [walletFormOpen, setWalletFormOpen] = useState(
    () => location.hash === "#wallet-management",
  );
  const [name, setName] = useState("");
  const [type, setType] = useState<AccountType>("CHECKING");
  const [openingBalanceInput, setOpeningBalanceInput] = useState("0.00");
  const [isLiquid, setIsLiquid] = useState(true);
  const [walletFieldErrors, setWalletFieldErrors] = useState<
    Record<string, string>
  >({});
  const [walletError, setWalletError] = useState<string | null>(null);
  const [walletSuccess, setWalletSuccess] = useState<string | null>(null);
  const [isCreatingWallet, setIsCreatingWallet] = useState(false);

  useEffect(() => {
    if (location.hash === "#wallet-management") {
      setWalletFormOpen(true);
    }
  }, [location.hash]);

  async function handleCurrencySubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCurrencyStatus(null);
    setCurrencyError(null);
    setSavingCurrency(true);

    try {
      await updateCurrency(selectedCurrency);
      setCurrencyStatus(
        `Base display currency updated to ${selectedCurrency}.`,
      );
    } catch (err: unknown) {
      setCurrencyError(
        err instanceof ApiClientError
          ? err.message
          : "Unable to update currency preference.",
      );
    } finally {
      setSavingCurrency(false);
    }
  }

  function handleTypeChange(nextType: AccountType) {
    setType(nextType);
    setIsLiquid(nextType !== "CREDIT");
  }

  async function handleCreateWallet(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setWalletError(null);
    setWalletSuccess(null);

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
      setWalletFieldErrors(nextErrors);
      return;
    }

    setWalletFieldErrors({});
    setIsCreatingWallet(true);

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
      setWalletSuccess(
        `Wallet "${trimmedName}" created. Inspect it anytime on the Accounts page.`,
      );
    } catch (err: unknown) {
      setWalletError(
        err instanceof ApiClientError
          ? err.message
          : "Unable to create account right now.",
      );
    } finally {
      setIsCreatingWallet(false);
    }
  }

  return (
    <div>
      <header className="page-header">
        <div>
          <h1>Settings</h1>
          <p className="page-subtitle">
            Manage your account profile, wallets, and base ledger currency.
          </p>
        </div>
      </header>

      <div className="section-stack">
        {/* Compact Key-Value Profile List */}
        <section className="surface" aria-labelledby="profile-heading">
          <h2 id="profile-heading">Account Profile</h2>
          <div className="kv-list">
            <div className="kv-row">
              <span className="kv-label">Email</span>
              <span className="kv-value">{user?.email}</span>
            </div>
            <div className="kv-row">
              <span className="kv-label">Role</span>
              <span className="kv-value">
                <span className="badge badge-info">{user?.role ?? "USER"}</span>
              </span>
            </div>
            <div className="kv-row">
              <span className="kv-label">Base Currency</span>
              <span className="kv-value text-mono">{user?.currency_code}</span>
            </div>
            <div className="kv-row">
              <span className="kv-label">Member Since</span>
              <span className="kv-value tabular-nums">
                {user?.created_at
                  ? new Date(user.created_at).toLocaleDateString("en-US", {
                      year: "numeric",
                      month: "short",
                      day: "numeric",
                    })
                  : "Unavailable"}
              </span>
            </div>
          </div>
        </section>

        {/* Collapsible Account & Wallet Management */}
        <section
          id="wallet-management"
          className="surface"
          aria-labelledby="wallet-management-heading"
        >
          <div
            className="section-header-row"
            style={{ marginBottom: walletFormOpen ? "var(--space-4)" : 0 }}
          >
            <div>
              <h2 id="wallet-management-heading">
                Account &amp; Wallet Management
              </h2>
              <p className="page-subtitle">
                Add checking, savings, cash, or credit wallets ({currencyCode}).
              </p>
            </div>
            <div className="inline-actions">
              <button
                type="button"
                className={
                  walletFormOpen
                    ? "btn btn-secondary btn-sm"
                    : "btn btn-primary btn-sm"
                }
                aria-expanded={walletFormOpen}
                onClick={() => setWalletFormOpen((prev) => !prev)}
              >
                {walletFormOpen ? "Hide Form" : "+ Add Wallet"}
              </button>
              <Link to="/accounts" className="btn btn-secondary btn-sm">
                View Accounts
              </Link>
            </div>
          </div>

          {walletSuccess && (
            <div
              className="banner banner-success"
              role="status"
              style={{
                marginTop: "var(--space-3)",
                marginBottom: "var(--space-3)",
              }}
            >
              {walletSuccess}
            </div>
          )}

          {walletError && (
            <div
              className="banner banner-error"
              role="alert"
              style={{ marginBottom: "var(--space-4)" }}
            >
              {walletError}
            </div>
          )}

          {walletFormOpen && (
            <form onSubmit={handleCreateWallet} noValidate>
              <div className="form-grid">
                <div className="field">
                  <label
                    htmlFor="settings-account-name"
                    className="field-label"
                  >
                    Account name
                  </label>
                  <input
                    id="settings-account-name"
                    type="text"
                    className="field-input"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    disabled={isCreatingWallet}
                    aria-invalid={Boolean(walletFieldErrors.name)}
                    placeholder="e.g., BPI Payroll or Emergency Fund"
                    required
                  />
                  {walletFieldErrors.name && (
                    <span className="field-error">
                      {walletFieldErrors.name}
                    </span>
                  )}
                </div>

                <div className="field">
                  <label
                    htmlFor="settings-account-type"
                    className="field-label"
                  >
                    Account type
                  </label>
                  <select
                    id="settings-account-type"
                    className="field-select"
                    value={type}
                    onChange={(e) =>
                      handleTypeChange(e.target.value as AccountType)
                    }
                    disabled={isCreatingWallet}
                  >
                    {ACCOUNT_TYPES.map((t) => (
                      <option key={t.value} value={t.value}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="field">
                  <label
                    htmlFor="settings-account-opening"
                    className="field-label"
                  >
                    Opening balance ({currencyCode})
                  </label>
                  <input
                    id="settings-account-opening"
                    type="text"
                    inputMode="decimal"
                    className="field-input tabular-nums"
                    value={openingBalanceInput}
                    onChange={(e) => setOpeningBalanceInput(e.target.value)}
                    disabled={isCreatingWallet}
                    aria-invalid={Boolean(walletFieldErrors.openingBalance)}
                    placeholder="0.00"
                    required
                  />
                  <span className="field-hint">
                    {type === "CREDIT"
                      ? "Use negative value (e.g., -5000.00) for existing card balance."
                      : "Non-negative amount with up to 2 decimals."}
                  </span>
                  {walletFieldErrors.openingBalance && (
                    <span className="field-error">
                      {walletFieldErrors.openingBalance}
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
                    disabled={isCreatingWallet}
                  />
                  <span>Include in Available Liquid Balance</span>
                </label>

                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={isCreatingWallet}
                >
                  {isCreatingWallet ? "Creating wallet…" : "Create wallet"}
                </button>
              </div>
            </form>
          )}
        </section>

        {/* Currency Preference */}
        <section className="surface" aria-labelledby="currency-heading">
          <h2 id="currency-heading">Currency Preference</h2>
          <p
            className="page-subtitle"
            style={{ marginBottom: "var(--space-4)" }}
          >
            Updates how monetary minor units are formatted across Money Shift
            without altering stored integer values.
          </p>

          {currencyStatus && (
            <div
              className="banner banner-success"
              role="status"
              style={{ marginBottom: "var(--space-4)" }}
            >
              {currencyStatus}
            </div>
          )}

          {currencyError && (
            <div
              className="banner banner-error"
              role="alert"
              style={{ marginBottom: "var(--space-4)" }}
            >
              {currencyError}
            </div>
          )}

          <form
            className="form-stack"
            onSubmit={handleCurrencySubmit}
            style={{ maxWidth: "360px" }}
          >
            <div className="field">
              <label htmlFor="settings-currency" className="field-label">
                Base currency
              </label>
              <select
                id="settings-currency"
                className="field-select"
                value={selectedCurrency}
                onChange={(e) => setSelectedCurrency(e.target.value)}
                disabled={savingCurrency}
              >
                {CURRENCY_OPTIONS.map((option) => (
                  <option key={option.code} value={option.code}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <button
                type="submit"
                className="btn btn-primary"
                disabled={
                  savingCurrency || selectedCurrency === user?.currency_code
                }
              >
                {savingCurrency ? "Saving…" : "Save currency"}
              </button>
            </div>
          </form>
        </section>
      </div>
    </div>
  );
}
