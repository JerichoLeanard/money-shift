import { useState, type FormEvent } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { ApiClientError } from "../api/client";
import { OfflineBanner } from "../components/OfflineBanner";
import { useAuth } from "../context/AuthContext";

interface LocationState {
  from?: { pathname?: string };
}

export function LoginPage() {
  const { user, isLoading, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (!isLoading && user) {
    const redirectTo =
      (location.state as LocationState | null)?.from?.pathname || "/";
    return <Navigate to={redirectTo} replace />;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);

    const nextFieldErrors: Record<string, string> = {};
    const trimmedEmail = email.trim();

    if (!trimmedEmail) {
      nextFieldErrors.email = "Email address is required.";
    }
    if (!password) {
      nextFieldErrors.password = "Password is required.";
    }

    if (Object.keys(nextFieldErrors).length > 0) {
      setFieldErrors(nextFieldErrors);
      return;
    }

    setFieldErrors({});
    setSubmitting(true);

    try {
      await login({ email: trimmedEmail, password });
      const redirectTo =
        (location.state as LocationState | null)?.from?.pathname || "/";
      navigate(redirectTo, { replace: true });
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
        setFormError("Unable to sign in right now. Please try again.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="auth-viewport">
      <OfflineBanner />
      <div className="auth-container">
        <section className="auth-card" aria-labelledby="login-heading">
          <div className="auth-header">
            <div className="brand-lockup">
              <span className="brand-mark" aria-hidden="true">
                MS
              </span>
              <span className="brand-name">Money Shift</span>
            </div>
            <h1 id="login-heading" className="auth-title">
              Sign in to your ledger
            </h1>
            <p className="auth-description">
              Access your accounts, budgets, and deterministic cashflow
              forecast.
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
              <label htmlFor="login-email" className="field-label">
                Email address
              </label>
              <input
                id="login-email"
                name="email"
                type="email"
                autoComplete="email"
                className="field-input"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={submitting}
                aria-invalid={Boolean(fieldErrors.email)}
                aria-describedby={
                  fieldErrors.email ? "login-email-error" : undefined
                }
                placeholder="you@example.com"
                required
              />
              {fieldErrors.email && (
                <span id="login-email-error" className="field-error">
                  {fieldErrors.email}
                </span>
              )}
            </div>

            <div className="field">
              <label htmlFor="login-password" className="field-label">
                Password
              </label>
              <input
                id="login-password"
                name="password"
                type="password"
                autoComplete="current-password"
                className="field-input"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                disabled={submitting}
                aria-invalid={Boolean(fieldErrors.password)}
                aria-describedby={
                  fieldErrors.password ? "login-password-error" : undefined
                }
                required
              />
              {fieldErrors.password && (
                <span id="login-password-error" className="field-error">
                  {fieldErrors.password}
                </span>
              )}
            </div>

            <button
              type="submit"
              className="btn btn-primary"
              disabled={submitting}
            >
              {submitting ? "Signing in…" : "Sign in"}
            </button>
          </form>

          <div className="auth-footer">
            <span>New to Money Shift?</span>
            <Link to="/register">Create an account</Link>
          </div>
        </section>
      </div>
    </div>
  );
}
