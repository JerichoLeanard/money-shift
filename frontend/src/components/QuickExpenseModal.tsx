import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import type { AccountDto } from "../api/accounts.api";
import { categoriesApi, type CategoryDto } from "../api/categories.api";
import { ApiClientError } from "../api/client";
import { transactionsApi } from "../api/transactions.api";
import { parseMajorToMinor } from "../utils/money";

interface QuickExpenseModalProps {
  open: boolean;
  accounts: AccountDto[];
  currencyCode: string;
  onClose: () => void;
  onCreated: () => Promise<void> | void;
}

function getTodayIsoDate(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function QuickExpenseModal({
  open,
  accounts,
  currencyCode,
  onClose,
  onCreated,
}: QuickExpenseModalProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);

  const [accountId, setAccountId] = useState("");
  const [amountInput, setAmountInput] = useState("");
  const [merchantRaw, setMerchantRaw] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [occurredOn, setOccurredOn] = useState(getTodayIsoDate);

  const [expenseCategories, setExpenseCategories] = useState<CategoryDto[]>([]);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Keep selected account valid whenever modal opens or accounts change
  useEffect(() => {
    if (accounts.length > 0 && !accounts.some((a) => a.id === accountId)) {
      setAccountId(accounts[0].id);
    }
  }, [accounts, accountId]);

  // Load expense categories when opened
  useEffect(() => {
    if (!open) return;
    let active = true;
    categoriesApi
      .listCategories()
      .then((res) => {
        if (!active) return;
        setExpenseCategories(
          res.categories.filter((c) => c.kind === "EXPENSE"),
        );
      })
      .catch(() => {
        // Optional field; auto-categorization still works if categories fail to load
      });
    return () => {
      active = false;
    };
  }, [open]);

  // Sync <dialog> open/close state
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open) {
      setFieldErrors({});
      setSubmitError(null);
      setOccurredOn(getTodayIsoDate());
      if (!dialog.open) {
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [open]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitError(null);

    const nextErrors: Record<string, string> = {};
    if (!accountId) {
      nextErrors.accountId = "Select an account.";
    }

    const parsed = parseMajorToMinor(amountInput, {
      allowNegative: false,
      allowZero: false,
    });
    if (!parsed.ok) {
      nextErrors.amount = parsed.error;
    }

    const trimmedMerchant = merchantRaw.trim();
    if (!trimmedMerchant) {
      nextErrors.merchantRaw = "Merchant or description is required.";
    }

    if (!occurredOn) {
      nextErrors.occurredOn = "Date is required.";
    }

    if (Object.keys(nextErrors).length > 0 || !parsed.ok) {
      setFieldErrors(nextErrors);
      return;
    }

    setFieldErrors({});
    setIsSubmitting(true);

    try {
      await transactionsApi.create({
        accountId,
        categoryId: categoryId || null,
        type: "EXPENSE",
        amountMinor: parsed.minor,
        merchantRaw: trimmedMerchant,
        occurredOn,
      });

      setAmountInput("");
      setMerchantRaw("");
      setCategoryId("");
      await onCreated();
      onClose();
    } catch (err: unknown) {
      if (err instanceof ApiClientError) {
        setSubmitError(err.message);
      } else {
        setSubmitError("Unable to record expense right now.");
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <dialog
      ref={dialogRef}
      className="ledger-dialog"
      style={{ width: "min(480px, calc(100vw - 32px))" }}
      onClose={onClose}
      aria-labelledby="quick-expense-title"
    >
      <div className="dialog-body">
        <div className="modal-header">
          <div>
            <h2 id="quick-expense-title">Add Expense</h2>
            <p className="field-hint">
              Immediately updates wallet balance and monthly totals.
            </p>
          </div>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={onClose}
            disabled={isSubmitting}
          >
            Close
          </button>
        </div>

        {submitError && (
          <div
            className="banner banner-error"
            role="alert"
            style={{ marginBottom: "var(--space-4)" }}
          >
            {submitError}
          </div>
        )}

        {accounts.length === 0 ? (
          <div className="empty-state">
            <div className="empty-state-title">No wallets available</div>
            <p className="empty-state-body">
              Create a wallet in{" "}
              <Link to="/settings#wallet-management" onClick={onClose}>
                Settings
              </Link>{" "}
              before recording an expense.
            </p>
          </div>
        ) : (
          <form className="form-stack" onSubmit={handleSubmit} noValidate>
            <div className="field">
              <label htmlFor="qe-amount" className="field-label">
                Amount ({currencyCode})
              </label>
              <input
                id="qe-amount"
                type="text"
                inputMode="decimal"
                className="field-input tabular-nums"
                placeholder="0.00"
                value={amountInput}
                onChange={(e) => setAmountInput(e.target.value)}
                disabled={isSubmitting}
                aria-invalid={Boolean(fieldErrors.amount)}
                aria-describedby={
                  fieldErrors.amount ? "qe-amount-error" : undefined
                }
                autoFocus
                required
              />
              {fieldErrors.amount && (
                <span id="qe-amount-error" className="field-error">
                  {fieldErrors.amount}
                </span>
              )}
            </div>

            <div className="field">
              <label htmlFor="qe-merchant" className="field-label">
                Merchant / Description
              </label>
              <input
                id="qe-merchant"
                type="text"
                className="field-input"
                placeholder="e.g., GrabFood, Mercury Drug, Meralco"
                value={merchantRaw}
                onChange={(e) => setMerchantRaw(e.target.value)}
                disabled={isSubmitting}
                aria-invalid={Boolean(fieldErrors.merchantRaw)}
                aria-describedby={
                  fieldErrors.merchantRaw ? "qe-merchant-error" : undefined
                }
                required
              />
              {fieldErrors.merchantRaw && (
                <span id="qe-merchant-error" className="field-error">
                  {fieldErrors.merchantRaw}
                </span>
              )}
            </div>

            <div
              className="form-grid"
              style={{ gridTemplateColumns: "1fr 1fr" }}
            >
              <div className="field">
                <label htmlFor="qe-account" className="field-label">
                  Wallet / Account
                </label>
                <select
                  id="qe-account"
                  className="field-select"
                  value={accountId}
                  onChange={(e) => setAccountId(e.target.value)}
                  disabled={isSubmitting}
                  aria-invalid={Boolean(fieldErrors.accountId)}
                >
                  {accounts.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.name}
                    </option>
                  ))}
                </select>
                {fieldErrors.accountId && (
                  <span className="field-error">{fieldErrors.accountId}</span>
                )}
              </div>

              <div className="field">
                <label htmlFor="qe-date" className="field-label">
                  Date
                </label>
                <input
                  id="qe-date"
                  type="date"
                  className="field-input tabular-nums"
                  value={occurredOn}
                  onChange={(e) => setOccurredOn(e.target.value)}
                  disabled={isSubmitting}
                  aria-invalid={Boolean(fieldErrors.occurredOn)}
                  required
                />
                {fieldErrors.occurredOn && (
                  <span className="field-error">{fieldErrors.occurredOn}</span>
                )}
              </div>
            </div>

            <div className="field">
              <label htmlFor="qe-category" className="field-label">
                Category (optional)
              </label>
              <select
                id="qe-category"
                className="field-select"
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                disabled={isSubmitting}
              >
                <option value="">Auto-categorize via keyword rules</option>
                {expenseCategories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name}
                    {cat.spending_class ? ` (${cat.spending_class})` : ""}
                  </option>
                ))}
              </select>
            </div>

            <div className="dialog-actions">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={onClose}
                disabled={isSubmitting}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="btn btn-primary"
                disabled={isSubmitting}
              >
                {isSubmitting ? "Recording…" : "Record Expense"}
              </button>
            </div>
          </form>
        )}
      </div>
    </dialog>
  );
}
