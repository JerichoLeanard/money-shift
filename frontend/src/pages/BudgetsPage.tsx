import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import {
  budgetsApi,
  type BudgetStatus,
  type MonthlyAnalyticsResponse,
} from "../api/budgets.api";
import {
  categoriesApi,
  type CategoryDto,
  type SpendingClass,
} from "../api/categories.api";
import { ApiClientError } from "../api/client";
import { useAuth } from "../context/AuthContext";
import {
  formatMinorToCurrency,
  parseMajorToMinor,
  subtractMinorUnits,
  toBigIntMinor,
} from "../utils/money";

interface MergedBudgetRow {
  key: string;
  categoryId: string | null;
  categoryName: string;
  spendingClass: SpendingClass | null;
  spentMinor: number;
  limitMinor: number | null;
  pctUsed: number | null;
  status: BudgetStatus;
}

function getCurrentMonthKey(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  return `${year}-${month}`;
}

function formatMajorFromMinor(minor: number): string {
  const abs = Math.abs(minor);
  const whole = Math.floor(abs / 100);
  const frac = String(abs % 100).padStart(2, "0");
  return `${whole}.${frac}`;
}

function getStatusBadge(status: BudgetStatus): {
  label: string;
  className: string;
} {
  switch (status) {
    case "EXCEEDED":
      return { label: "Exceeded", className: "badge badge-danger" };
    case "WARNING":
      return { label: "Approaching", className: "badge badge-warning" };
    case "OK":
      return { label: "On Track", className: "badge badge-essential" };
    case "NO_CAP":
      return { label: "No Cap", className: "badge" };
  }
}

export function BudgetsPage() {
  const { user } = useAuth();
  const currencyCode = user?.currency_code ?? "PHP";

  const [monthKey, setMonthKey] = useState(getCurrentMonthKey);
  const [analytics, setAnalytics] = useState<MonthlyAnalyticsResponse | null>(
    null,
  );
  const [expenseCategories, setExpenseCategories] = useState<CategoryDto[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Set Cap Modal state
  const [capModalOpen, setCapModalOpen] = useState(false);
  const capDialogRef = useRef<HTMLDialogElement | null>(null);
  const [selectedCategoryId, setSelectedCategoryId] = useState("");
  const [limitInput, setLimitInput] = useState("");
  const [formFieldErrors, setFormFieldErrors] = useState<
    Record<string, string>
  >({});
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveSuccess, setSaveSuccess] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const loadBudgetData = useCallback(async (targetMonth: string) => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const [analyticsRes, categoriesRes] = await Promise.all([
        budgetsApi.getMonthlyAnalytics(targetMonth),
        categoriesApi.listCategories(),
      ]);

      const expensesOnly = categoriesRes.categories.filter(
        (c) => c.kind === "EXPENSE",
      );
      setAnalytics(analyticsRes);
      setExpenseCategories(expensesOnly);
      setSelectedCategoryId((prev) =>
        prev && expensesOnly.some((c) => c.id === prev)
          ? prev
          : (expensesOnly[0]?.id ?? ""),
      );
    } catch (err: unknown) {
      setLoadError(
        err instanceof ApiClientError
          ? err.message
          : "Unable to load monthly budget data.",
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadBudgetData(monthKey);
  }, [monthKey, loadBudgetData]);

  useEffect(() => {
    const dialog = capDialogRef.current;
    if (!dialog) return;

    if (capModalOpen) {
      setFormFieldErrors({});
      setSaveError(null);
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [capModalOpen]);

  const mergedRows = useMemo<MergedBudgetRow[]>(() => {
    if (!analytics) return [];

    const byId = new Map<string, MergedBudgetRow>();
    const uncategorizedRows: MergedBudgetRow[] = [];

    for (const item of analytics.categories) {
      if (item.categoryId === null) {
        uncategorizedRows.push({
          key: "uncategorized",
          categoryId: null,
          categoryName: item.categoryName,
          spendingClass: null,
          spentMinor: item.spentMinor,
          limitMinor: item.limitMinor,
          pctUsed: item.pctUsed,
          status: item.status,
        });
      } else {
        byId.set(item.categoryId, {
          key: item.categoryId,
          categoryId: item.categoryId,
          categoryName: item.categoryName,
          spendingClass: item.spendingClass,
          spentMinor: item.spentMinor,
          limitMinor: item.limitMinor,
          pctUsed: item.pctUsed,
          status: item.status,
        });
      }
    }

    for (const cat of expenseCategories) {
      if (!byId.has(cat.id)) {
        byId.set(cat.id, {
          key: cat.id,
          categoryId: cat.id,
          categoryName: cat.name,
          spendingClass: cat.spending_class,
          spentMinor: 0,
          limitMinor: null,
          pctUsed: null,
          status: "NO_CAP",
        });
      }
    }

    return [...byId.values(), ...uncategorizedRows].sort((a, b) => {
      const aHasCap = a.limitMinor !== null ? 0 : 1;
      const bHasCap = b.limitMinor !== null ? 0 : 1;
      if (aHasCap !== bHasCap) return aHasCap - bHasCap;
      if (b.spentMinor !== a.spentMinor) return b.spentMinor - a.spentMinor;
      return a.categoryName.localeCompare(b.categoryName);
    });
  }, [analytics, expenseCategories]);

  const summary = useMemo(() => {
    let totalCapBig = 0n;
    let totalCappedSpentBig = 0n;
    let cappedCount = 0;
    let alertCount = 0;

    for (const row of mergedRows) {
      if (row.limitMinor !== null) {
        cappedCount += 1;
        totalCapBig += toBigIntMinor(row.limitMinor);
        totalCappedSpentBig += toBigIntMinor(row.spentMinor);
      }
      if (row.status === "WARNING" || row.status === "EXCEEDED") {
        alertCount += 1;
      }
    }

    return {
      totalCapBig,
      totalCappedSpentBig,
      remainingBig: totalCapBig - totalCappedSpentBig,
      cappedCount,
      alertCount,
    };
  }, [mergedRows]);

  useEffect(() => {
    const onFab = (event: Event) => {
      event.preventDefault();
      if (expenseCategories.length > 0) setCapModalOpen(true);
    };
    window.addEventListener("money-shift:fab", onFab);
    return () => window.removeEventListener("money-shift:fab", onFab);
  }, [expenseCategories.length]);

  function openCapModal(
    categoryId?: string,
    existingLimitMinor?: number | null,
  ) {
    if (categoryId) {
      setSelectedCategoryId(categoryId);
    }
    setLimitInput(
      existingLimitMinor !== null && existingLimitMinor !== undefined
        ? formatMajorFromMinor(existingLimitMinor)
        : "",
    );
    setSaveSuccess(null);
    setCapModalOpen(true);
  }

  async function handleSaveCap(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaveError(null);
    setSaveSuccess(null);

    const nextErrors: Record<string, string> = {};
    if (!selectedCategoryId) nextErrors.categoryId = "Select a category.";

    const parsed = parseMajorToMinor(limitInput, {
      allowNegative: false,
      allowZero: false,
    });
    if (!parsed.ok) nextErrors.limit = parsed.error;

    if (Object.keys(nextErrors).length > 0 || !parsed.ok) {
      setFormFieldErrors(nextErrors);
      return;
    }

    setFormFieldErrors({});
    setIsSaving(true);

    try {
      const res = await budgetsApi.upsertBudget({
        categoryId: selectedCategoryId,
        monthKey,
        limitMinor: parsed.minor,
      });

      setSaveSuccess(
        `Saved ${monthKey} cap for "${res.budget.category_name}": ${formatMinorToCurrency(
          res.budget.limit_minor,
          currencyCode,
        )}.`,
      );
      setCapModalOpen(false);
      await loadBudgetData(monthKey);
    } catch (err: unknown) {
      setSaveError(
        err instanceof ApiClientError
          ? err.message
          : "Unable to save monthly budget cap.",
      );
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <div>
      <header className="page-header">
        <div>
          <h1>Budgets</h1>
          <p className="page-subtitle">
            Monitor monthly spending caps and 80% / 100% threshold alerts.
          </p>
        </div>

        <div className="inline-actions">
          <label htmlFor="budgets-month" className="sr-only">
            Budget month
          </label>
          <input
            id="budgets-month"
            type="month"
            className="field-input tabular-nums"
            style={{ width: "auto" }}
            value={monthKey}
            onChange={(e) => {
              if (e.target.value) setMonthKey(e.target.value);
            }}
          />
          <button
            type="button"
            className="btn btn-primary"
            disabled={expenseCategories.length === 0}
            onClick={() => openCapModal()}
          >
            + Set Cap
          </button>
        </div>
      </header>

      <div className="section-stack">
        {saveSuccess && (
          <div className="banner banner-success" role="status">
            {saveSuccess}
          </div>
        )}

        {isLoading && (
          <section className="surface">
            <p className="text-secondary" role="status" aria-live="polite">
              Loading monthly budgets for {monthKey}…
            </p>
          </section>
        )}

        {!isLoading && loadError && (
          <section className="surface">
            <div className="banner banner-error" role="alert">
              <p>{loadError}</p>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                style={{ marginTop: "var(--space-3)" }}
                onClick={() => void loadBudgetData(monthKey)}
              >
                Retry
              </button>
            </div>
          </section>
        )}

        {!isLoading && !loadError && analytics && (
          <>
            {/* 1. Hero Capped Spend Card */}
            <section
              className="bento-hero bento-hero-teal"
              aria-labelledby="budget-summary-heading"
            >
              <div
                className="inline-actions"
                style={{ justifyContent: "space-between" }}
              >
                <div className="bento-kicker" id="budget-summary-heading">
                  {monthKey} CAPPED SPEND
                </div>
                {summary.alertCount > 0 && (
                  <span className="badge badge-warning">
                    {summary.alertCount} alert
                    {summary.alertCount > 1 ? "s" : ""}
                  </span>
                )}
              </div>

              <div className="bento-hero-value">
                {formatMinorToCurrency(
                  summary.totalCappedSpentBig,
                  currencyCode,
                )}
              </div>

              <p className="bento-hero-caption tabular-nums">
                of{" "}
                <strong>
                  {formatMinorToCurrency(summary.totalCapBig, currencyCode)}
                </strong>{" "}
                capped across {summary.cappedCount} categories ·{" "}
                <strong
                  className={
                    summary.remainingBig < 0n
                      ? "money-negative"
                      : "money-positive"
                  }
                >
                  {summary.remainingBig < 0n
                    ? `Over by ${formatMinorToCurrency(-summary.remainingBig, currencyCode)}`
                    : `${formatMinorToCurrency(summary.remainingBig, currencyCode)} remaining`}
                </strong>
              </p>

              {summary.totalCapBig > 0n && (
                <div
                  className="meter-track"
                  style={{
                    marginTop: "var(--space-4)",
                    backgroundColor: "var(--white)",
                  }}
                  role="progressbar"
                  aria-label="Overall monthly budget utilization"
                  aria-valuenow={Number(
                    (summary.totalCappedSpentBig * 100n) / summary.totalCapBig,
                  )}
                  aria-valuemin={0}
                  aria-valuemax={100}
                >
                  <div
                    className={
                      summary.remainingBig < 0n
                        ? "meter-fill meter-fill-danger"
                        : Number(
                              (summary.totalCappedSpentBig * 100n) /
                                summary.totalCapBig,
                            ) >= 80
                          ? "meter-fill meter-fill-warning"
                          : "meter-fill"
                    }
                    style={{
                      width: `${Math.min(
                        100,
                        Math.max(
                          0,
                          Number(
                            (summary.totalCappedSpentBig * 100n) /
                              summary.totalCapBig,
                          ),
                        ),
                      )}%`,
                    }}
                  />
                </div>
              )}
            </section>

            {/* 2. Category Utilization (Immediately Prominent) */}
            <section
              className="surface surface-mobile-flat"
              aria-labelledby="budget-list-heading"
            >
              <div className="section-header-row">
                <div>
                  <h2 id="budget-list-heading">Category Utilization</h2>
                  <p className="page-subtitle">
                    Tap any category&apos;s button to set or adjust its cap.
                  </p>
                </div>
              </div>

              {mergedRows.length === 0 ? (
                <div className="empty-state">
                  <div className="empty-state-title">
                    No expense categories found
                  </div>
                  <p className="empty-state-body">
                    Add expense categories in Transactions → Categories &amp;
                    Rules to start setting monthly caps.
                  </p>
                </div>
              ) : (
                <>
                  {/* Desktop Table */}
                  <div className="desktop-only">
                    <table className="ledger-table">
                      <thead>
                        <tr>
                          <th scope="col">Category</th>
                          <th scope="col" className="col-num">
                            Spent ({currencyCode})
                          </th>
                          <th scope="col" className="col-num">
                            Cap &amp; Headroom
                          </th>
                          <th scope="col">Utilization</th>
                          <th scope="col" className="col-num">
                            Action
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {mergedRows.map((row) => {
                          const badge = getStatusBadge(row.status);
                          const remainingMinor =
                            row.limitMinor !== null
                              ? subtractMinorUnits(
                                  row.limitMinor,
                                  row.spentMinor,
                                )
                              : null;
                          const clampedPct =
                            row.pctUsed !== null
                              ? Math.min(100, Math.max(0, row.pctUsed))
                              : 0;

                          return (
                            <tr key={row.key}>
                              <td>
                                <div className="cell-primary">
                                  {row.categoryName}
                                </div>
                                <div className="cell-meta-row">
                                  {row.spendingClass === "ESSENTIAL" && (
                                    <span className="badge badge-essential">
                                      Essential
                                    </span>
                                  )}
                                  {row.spendingClass === "LUXURY" && (
                                    <span className="badge badge-luxury">
                                      Luxury
                                    </span>
                                  )}
                                  <span className={badge.className}>
                                    {badge.label}
                                  </span>
                                </div>
                              </td>

                              <td className="col-num money-nowrap">
                                <strong>
                                  {formatMinorToCurrency(
                                    row.spentMinor,
                                    currencyCode,
                                  )}
                                </strong>
                              </td>

                              <td className="col-num">
                                {row.limitMinor !== null ? (
                                  <div>
                                    <div className="money-nowrap">
                                      {formatMinorToCurrency(
                                        row.limitMinor,
                                        currencyCode,
                                      )}
                                    </div>
                                    {remainingMinor !== null && (
                                      <div
                                        className={
                                          remainingMinor < 0n
                                            ? "cell-sub money-nowrap money-negative"
                                            : "cell-sub money-nowrap money-positive"
                                        }
                                      >
                                        {remainingMinor < 0n
                                          ? "Over "
                                          : "Left "}
                                        {formatMinorToCurrency(
                                          remainingMinor < 0n
                                            ? -remainingMinor
                                            : remainingMinor,
                                          currencyCode,
                                        )}
                                      </div>
                                    )}
                                  </div>
                                ) : (
                                  <span className="text-muted">—</span>
                                )}
                              </td>

                              <td>
                                {row.pctUsed !== null ? (
                                  <div className="inline-actions">
                                    <div
                                      className="meter-track"
                                      role="progressbar"
                                      aria-label={`${row.categoryName} budget utilization`}
                                      aria-valuenow={row.pctUsed}
                                      aria-valuemin={0}
                                      aria-valuemax={100}
                                    >
                                      <div
                                        className={
                                          row.status === "EXCEEDED"
                                            ? "meter-fill meter-fill-danger"
                                            : row.status === "WARNING"
                                              ? "meter-fill meter-fill-warning"
                                              : "meter-fill"
                                        }
                                        style={{ width: `${clampedPct}%` }}
                                      />
                                    </div>
                                    <span className="tabular-nums field-hint">
                                      {row.pctUsed}%
                                    </span>
                                  </div>
                                ) : (
                                  <span className="text-muted">—</span>
                                )}
                              </td>

                              <td className="col-num">
                                {row.categoryId ? (
                                  <button
                                    type="button"
                                    className="btn btn-secondary btn-sm"
                                    onClick={() =>
                                      openCapModal(
                                        row.categoryId!,
                                        row.limitMinor,
                                      )
                                    }
                                  >
                                    {row.limitMinor !== null
                                      ? "Edit cap"
                                      : "Set cap"}
                                  </button>
                                ) : (
                                  <span className="text-muted">—</span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Dedicated Mobile Budget Cards (no duplicate badges or blank labels) */}
                  <div className="mobile-only card-list">
                    {mergedRows.map((row) => {
                      const badge = getStatusBadge(row.status);
                      const remainingMinor =
                        row.limitMinor !== null
                          ? subtractMinorUnits(row.limitMinor, row.spentMinor)
                          : null;
                      const clampedPct =
                        row.pctUsed !== null
                          ? Math.min(100, Math.max(0, row.pctUsed))
                          : 0;

                      return (
                        <article key={row.key} className="data-card">
                          <div className="data-card-top">
                            <div className="data-card-title">
                              {row.categoryName}
                            </div>
                            <div className="data-card-amount">
                              {formatMinorToCurrency(
                                row.spentMinor,
                                currencyCode,
                              )}
                            </div>
                          </div>

                          <div className="data-card-meta">
                            {row.spendingClass === "ESSENTIAL" && (
                              <span className="badge badge-essential">
                                Essential
                              </span>
                            )}
                            {row.spendingClass === "LUXURY" && (
                              <span className="badge badge-luxury">Luxury</span>
                            )}
                            <span className={badge.className}>
                              {badge.label}
                            </span>
                            {row.limitMinor !== null && (
                              <span className="tabular-nums">
                                Cap{" "}
                                {formatMinorToCurrency(
                                  row.limitMinor,
                                  currencyCode,
                                )}
                              </span>
                            )}
                          </div>

                          {row.pctUsed !== null && (
                            <div style={{ marginTop: "var(--space-1)" }}>
                              <div
                                className="meter-track"
                                role="progressbar"
                                aria-label={`${row.categoryName} utilization`}
                                aria-valuenow={row.pctUsed}
                                aria-valuemin={0}
                                aria-valuemax={100}
                              >
                                <div
                                  className={
                                    row.status === "EXCEEDED"
                                      ? "meter-fill meter-fill-danger"
                                      : row.status === "WARNING"
                                        ? "meter-fill meter-fill-warning"
                                        : "meter-fill"
                                  }
                                  style={{ width: `${clampedPct}%` }}
                                />
                              </div>
                              <div
                                className="inline-actions"
                                style={{
                                  justifyContent: "space-between",
                                  marginTop: "4px",
                                  fontSize: "var(--text-caption)",
                                }}
                              >
                                <span className="tabular-nums text-secondary">
                                  {row.pctUsed}% used
                                </span>
                                {remainingMinor !== null && (
                                  <span
                                    className={
                                      remainingMinor < 0n
                                        ? "money-nowrap money-negative"
                                        : "money-nowrap money-positive"
                                    }
                                  >
                                    {remainingMinor < 0n ? "Over " : "Left "}
                                    {formatMinorToCurrency(
                                      remainingMinor < 0n
                                        ? -remainingMinor
                                        : remainingMinor,
                                      currencyCode,
                                    )}
                                  </span>
                                )}
                              </div>
                            </div>
                          )}

                          {row.categoryId && (
                            <div className="data-card-actions">
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                onClick={() =>
                                  openCapModal(row.categoryId!, row.limitMinor)
                                }
                              >
                                {row.limitMinor !== null
                                  ? "Edit cap"
                                  : "Set cap"}
                              </button>
                            </div>
                          )}
                        </article>
                      );
                    })}
                  </div>
                </>
              )}
            </section>
          </>
        )}
      </div>

      {/* Modal: Set or Update Monthly Cap */}
      <dialog
        ref={capDialogRef}
        className="ledger-dialog"
        style={{ width: "min(460px, calc(100vw - 32px))" }}
        onClose={() => setCapModalOpen(false)}
        aria-labelledby="set-cap-modal-title"
      >
        <div className="dialog-body">
          <div className="modal-header">
            <div>
              <h2 id="set-cap-modal-title">Set Category Cap</h2>
              <p className="field-hint">
                Applies to {monthKey} in {currencyCode}.
              </p>
            </div>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setCapModalOpen(false)}
              disabled={isSaving}
            >
              Close
            </button>
          </div>

          {saveError && (
            <div
              className="banner banner-error"
              role="alert"
              style={{ marginBottom: "var(--space-4)" }}
            >
              {saveError}
            </div>
          )}

          <form className="form-stack" onSubmit={handleSaveCap} noValidate>
            <div className="field">
              <label htmlFor="budget-category" className="field-label">
                Expense category
              </label>
              <select
                id="budget-category"
                className="field-select"
                value={selectedCategoryId}
                onChange={(e) => setSelectedCategoryId(e.target.value)}
                disabled={isSaving}
                aria-invalid={Boolean(formFieldErrors.categoryId)}
              >
                {expenseCategories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name}
                    {cat.spending_class ? ` (${cat.spending_class})` : ""}
                  </option>
                ))}
              </select>
              {formFieldErrors.categoryId && (
                <span className="field-error">
                  {formFieldErrors.categoryId}
                </span>
              )}
            </div>

            <div className="field">
              <label htmlFor="budget-limit" className="field-label">
                Monthly cap ({currencyCode})
              </label>
              <input
                id="budget-limit"
                type="text"
                inputMode="decimal"
                className="field-input tabular-nums"
                value={limitInput}
                onChange={(e) => setLimitInput(e.target.value)}
                disabled={isSaving}
                aria-invalid={Boolean(formFieldErrors.limit)}
                placeholder="e.g., 5000.00"
                required
              />
              {formFieldErrors.limit && (
                <span className="field-error">{formFieldErrors.limit}</span>
              )}
            </div>

            <div className="dialog-actions">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setCapModalOpen(false)}
                disabled={isSaving}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="btn btn-primary"
                disabled={isSaving}
              >
                {isSaving ? "Saving…" : "Save cap"}
              </button>
            </div>
          </form>
        </div>
      </dialog>
    </div>
  );
}
