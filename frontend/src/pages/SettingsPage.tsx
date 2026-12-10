import { useState, type FormEvent } from "react";
import { ApiClientError } from "../api/client";
import { useAuth } from "../context/AuthContext";

const CURRENCY_OPTIONS = [
  { code: "PHP", label: "PHP — Philippine Peso (₱)" },
  { code: "USD", label: "USD — US Dollar ($)" },
  { code: "EUR", label: "EUR — Euro (€)" },
  { code: "GBP", label: "GBP — British Pound (£)" },
  { code: "SGD", label: "SGD — Singapore Dollar (S$)" },
  { code: "JPY", label: "JPY — Japanese Yen (¥)" },
];

export function SettingsPage() {
  const { user, updateCurrency } = useAuth();
  const [selectedCurrency, setSelectedCurrency] = useState(
    user?.currency_code ?? "PHP",
  );
  const [saving, setSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function handleCurrencySubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setStatusMessage(null);
    setErrorMessage(null);
    setSaving(true);

    try {
      await updateCurrency(selectedCurrency);
      setStatusMessage(`Base display currency updated to ${selectedCurrency}.`);
    } catch (err: unknown) {
      if (err instanceof ApiClientError) {
        setErrorMessage(err.message);
      } else {
        setErrorMessage("Unable to update currency preference.");
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      <header className="page-header">
        <div>
          <h1>Settings</h1>
          <p className="page-subtitle">
            Manage your account profile and base ledger currency.
          </p>
        </div>
      </header>

      <div className="form-stack">
        <section className="surface" aria-labelledby="profile-heading">
          <h2 id="profile-heading">Account Profile</h2>
          <div className="detail-list">
            <div className="detail-item">
              <div className="detail-label">Signed-in Email</div>
              <div className="detail-value">{user?.email}</div>
            </div>
            <div className="detail-item">
              <div className="detail-label">Active Currency</div>
              <div className="detail-value text-mono">
                {user?.currency_code}
              </div>
            </div>
            <div className="detail-item">
              <div className="detail-label">Account Created</div>
              <div className="detail-value tabular-nums">
                {user?.created_at
                  ? new Date(user.created_at).toLocaleDateString("en-US", {
                      year: "numeric",
                      month: "short",
                      day: "numeric",
                    })
                  : "Unavailable"}
              </div>
            </div>
          </div>
        </section>

        <section className="surface" aria-labelledby="currency-heading">
          <h2 id="currency-heading">Currency Preference</h2>
          <p
            className="page-subtitle"
            style={{ marginBottom: "var(--space-4)" }}
          >
            Changing currency updates how monetary minor units are formatted
            across Money Shift without altering stored integer values.
          </p>

          {statusMessage && (
            <div
              className="banner banner-success"
              role="status"
              style={{ marginBottom: "var(--space-4)" }}
            >
              {statusMessage}
            </div>
          )}

          {errorMessage && (
            <div
              className="banner banner-error"
              role="alert"
              style={{ marginBottom: "var(--space-4)" }}
            >
              {errorMessage}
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
                disabled={saving}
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
                disabled={saving || selectedCurrency === user?.currency_code}
              >
                {saving ? "Saving…" : "Save currency"}
              </button>
            </div>
          </form>
        </section>
      </div>
    </div>
  );
}
