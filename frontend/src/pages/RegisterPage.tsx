import { useState, type FormEvent } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { ApiClientError } from "../api/client";
import { OfflineBanner } from "../components/OfflineBanner";
import { useAuth } from "../context/AuthContext";

const SUPPORTED_CURRENCIES = [
  { code: "PHP", label: "PHP — Philippine Peso (₱)" },
  { code: "USD", label: "USD — US Dollar ($)" },
  { code: "EUR", label: "EUR — Euro (€)" },
  { code: "GBP", label: "GBP — British Pound (£)" },
  { code: "SGD", label: "SGD — Singapore Dollar (S$)" },
  { code: "JPY", label: "JPY — Japanese Yen (¥)" },
];

export function RegisterPage() {
  const { user, isLoading, register } = useAuth();
  const navigate = useNavigate();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [currencyCode, setCurrencyCode] = useState("PHP");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (!isLoading && user) {
    return <Navigate to="/" replace />;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);

    const nextFieldErrors: Record<string, string> = {};
    const trimmedEmail = email.trim();

    if (!trimmedEmail) {
      nextFieldErrors.email = "Email address is required.";
    }
    if (password.length < 8) {
      nextFieldErrors.password = "Password must be at least 8 characters.";
    }

    if (Object.keys(nextFieldErrors).length > 0) {
      setFieldErrors(nextFieldErrors);
      return;
    }

    setFieldErrors({});
    setSubmitting(true);

    try {
      await register({
        email: trimmedEmail,
        password,
        currencyCode,
      });
      navigate("/", { replace: true });
    } catch (err: unknown) {
      if (err instanceof ApiClientError) {
        const mapped: Record<string, string> = {};
        for (const item of err.details) {
          if (item.field) {
            mapped[item.field] = item.reason;
          }
        }
        setFieldErrors(mapped);
        setFormError(err.message);
      } else {
        setFormError(
          "Unable to create your account right now. Please try again.",
        );
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="auth-viewport">
      <OfflineBanner />
      <div className="auth-container">
        <section className="auth-card" aria-labelledby="register-heading">
          <div className="auth-header">
            <div className="brand-lockup">
              <span className="brand-mark" aria-hidden="true">
                MS
              </span>
              <span className="brand-name">Money Shift</span>
            </div>
            <h1 id="register-heading" className="auth-title">
              Create your ledger account
            </h1>
            <p className="auth-description">
              Set your base reporting currency to start tracking balances and
              cashflow.
            </p>
          </div>

          {formError && (
            <div
              className="banner banner-error"
              role="alert"
              style={{ marginBottom: "var(--space-4)" }}
            >
              {formError}
            </div>
          )}

          <form className="form-stack" onSubmit={handleSubmit} noValidate>
            <div className="field">
              <label htmlFor="register-email" className="field-label">
                Email address
              </label>
              <input
                id="register-email"
                name="email"
                type="email"
                autoComplete="email"
                className="field-input"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={submitting}
                aria-invalid={Boolean(fieldErrors.email)}
                aria-describedby={
                  fieldErrors.email ? "register-email-error" : undefined
                }
                placeholder="you@example.com"
                required
              />
              {fieldErrors.email && (
                <span id="register-email-error" className="field-error">
                  {fieldErrors.email}
                </span>
              )}
            </div>

            <div className="field">
              <label htmlFor="register-password" className="field-label">
                Password
              </label>
              <input
                id="register-password"
                name="password"
                type="password"
                autoComplete="new-password"
                className="field-input"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                disabled={submitting}
                aria-invalid={Boolean(fieldErrors.password)}
                aria-describedby="register-password-hint register-password-error"
                required
              />
              <span id="register-password-hint" className="field-hint">
                Minimum 8 characters.
              </span>
              {fieldErrors.password && (
                <span id="register-password-error" className="field-error">
                  {fieldErrors.password}
                </span>
              )}
            </div>

            <div className="field">
              <label htmlFor="register-currency" className="field-label">
                Base currency
              </label>
              <select
                id="register-currency"
                name="currencyCode"
                className="field-select"
                value={currencyCode}
                onChange={(e) => setCurrencyCode(e.target.value)}
                disabled={submitting}
                aria-invalid={Boolean(fieldErrors.currencyCode)}
              >
                {SUPPORTED_CURRENCIES.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.label}
                  </option>
                ))}
              </select>
              <span className="field-hint">
                All ledger minor units and forecasts display in this currency.
              </span>
            </div>

            <button
              type="submit"
              className="btn btn-primary"
              disabled={submitting}
            >
              {submitting ? "Creating account…" : "Create account"}
            </button>
          </form>

          <div className="auth-footer">
            <span>Already have an account?</span>
            <Link to="/login">Sign in</Link>
          </div>
        </section>
      </div>
    </div>
  );
}
