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
    case "OK":
      return { label: "Within Cap", className: "badge badge-income" };
    case "WARNING":
      return { label: "Warning (80%+)", className: "badge badge-warning" };
    case "EXCEEDED":
      return { label: "Exceeded", className: "badge badge-danger" };
    case "NO_CAP":
      return { label: "No Cap", className: "badge" };
  }
}

export function BudgetsPage() {
  const { user } = useAuth();
  const currencyCode = user?.currency_code ?? "PHP";

  const [monthKey, setMonthKey] = useState<string>(getCurrentMonthKey);
  const [analytics, setAnalytics] = useState<MonthlyAnalyticsResponse | null>(
    null,
  );
  const [expenseCategories, setExpenseCategories] = useState<CategoryDto[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Upsert budget cap form state
  const amountInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedCategoryId, setSelectedCategoryId] = useState("");
  const [limitInput, setLimitInput] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveSuccess, setSaveSuccess] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const loadBudgetData = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const [analyticsRes, categoriesRes] = await Promise.all([
        budgetsApi.getMonthlyAnalytics(monthKey),
        categoriesApi.listCategories(),
      ]);
      const onlyExpenses = categoriesRes.categories.filter(
        (c) => c.kind === "EXPENSE",
      );
      setAnalytics(analyticsRes);
      setExpenseCategories(onlyExpenses);
      setSelectedCategoryId((prev) =>
        prev && onlyExpenses.some((c) => c.id === prev)
          ? prev
          : (onlyExpenses[0]?.id ?? ""),
      );
    } catch (err: unknown) {
      if (err instanceof ApiClientError) {
        setLoadError(err.message);
      } else {
        setLoadError("Unable to load monthly budget data right now.");
      }
    } finally {
      setIsLoading(false);
    }
  }, [monthKey]);

  useEffect(() => {
    void loadBudgetData();
  }, [loadBudgetData]);

  const mergedRows = useMemo<MergedBudgetRow[]>(() => {
    const rows: MergedBudgetRow[] = [];
    const seenCategoryIds = new Set<string>();

    for (const item of analytics?.categories ?? []) {
      if (item.categoryId) {
        seenCategoryIds.add(item.categoryId);
      }
      rows.push({
        key: item.categoryId ?? "uncategorized",
        categoryId: item.categoryId,
        categoryName: item.categoryName,
        spendingClass: item.spendingClass,
        spentMinor: item.spentMinor,
        limitMinor: item.limitMinor,
        pctUsed: item.pctUsed,
        status: item.status,
      });
    }

    for (const cat of expenseCategories) {
      if (!seenCategoryIds.has(cat.id)) {
        rows.push({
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

    return rows;
  }, [analytics, expenseCategories]);

  const budgetSummary = useMemo(() => {
    let totalCapMinor = 0n;
    let totalSpentInCappedMinor = 0n;
    let cappedCount = 0;

    for (const row of mergedRows) {
      if (row.limitMinor !== null) {
        cappedCount += 1;
        totalCapMinor += toBigIntMinor(row.limitMinor);
        totalSpentInCappedMinor += toBigIntMinor(row.spentMinor);
      }
    }

    return {
      cappedCount,
      totalCapMinor,
      totalSpentInCappedMinor,
      remainingCapMinor: totalCapMinor - totalSpentInCappedMinor,
    };
  }, [mergedRows]);

  function handleSelectRowForEdit(row: MergedBudgetRow) {
    if (!row.categoryId) return;
    setSelectedCategoryId(row.categoryId);
    setLimitInput(
      row.limitMinor !== null ? formatMajorFromMinor(row.limitMinor) : "",
    );
    setFieldErrors({});
    setSaveError(null);
    setSaveSuccess(null);
    amountInputRef.current?.focus();
  }

  async function handleUpsertBudget(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaveError(null);
    setSaveSuccess(null);

    const nextErrors: Record<string, string> = {};
    if (!selectedCategoryId) {
      nextErrors.categoryId = "Select an expense category.";
    }
    if (!/^\d{4}-\d{2}$/.test(monthKey)) {
      nextErrors.monthKey = "Select a valid month.";
    }

    const parsed = parseMajorToMinor(limitInput, {
      allowNegative: false,
      allowZero: false,
    });
    if (!parsed.ok) {
      nextErrors.limit = parsed.error;
    }

    if (Object.keys(nextErrors).length > 0 || !parsed.ok) {
      setFieldErrors(nextErrors);
      return;
    }

    setFieldErrors({});
    setIsSaving(true);

    try {
      const res = await budgetsApi.upsertBudget({
        categoryId: selectedCategoryId,
        monthKey,
        limitMinor: parsed.minor,
      });
      setLimitInput("");
      setSaveSuccess(
        `Saved ${formatMinorToCurrency(res.budget.limit_minor, currencyCode)} monthly cap for ${res.budget.category_name} (${res.budget.month_key}).`,
      );
      await loadBudgetData();
    } catch (err: unknown) {
      if (err instanceof ApiClientError) {
        const mapped: Record<string, string> = {};
        for (const item of err.details) {
          if (item.field) mapped[item.field] = item.reason;
        }
        setFieldErrors(mapped);
        setSaveError(err.message);
      } else {
        setSaveError("Unable to save budget cap right now.");
      }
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
            Set monthly spending limits per expense category and track real-time
            utilization.
          </p>
        </div>

        <div className="field" style={{ minWidth: "180px" }}>
          <label htmlFor="budget-month-picker" className="field-label">
            Budget month
          </label>
          <input
            id="budget-month-picker"
            type="month"
            className="field-input tabular-nums"
            value={monthKey}
            onChange={(e) => {
              if (e.target.value) {
                setMonthKey(e.target.value);
                setSaveSuccess(null);
                setSaveError(null);
              }
            }}
          />
        </div>
      </header>

      <div className="section-stack">
        {/* Set / Update Monthly Cap Form */}
        <section className="surface" aria-labelledby="set-budget-heading">
          <h2 id="set-budget-heading">Set Category Cap ({monthKey})</h2>
          <p
            className="page-subtitle"
            style={{ marginBottom: "var(--space-4)" }}
          >
            Saving a cap for a category that already has a limit in {monthKey}{" "}
            replaces the previous cap.
          </p>

          {saveSuccess && (
            <div
              className="banner banner-success"
              role="status"
              style={{ marginBottom: "var(--space-4)" }}
            >
              {saveSuccess}
            </div>
          )}

          {saveError && (
            <div
              className="banner banner-error"
              role="alert"
              style={{ marginBottom: "var(--space-4)" }}
            >
              {saveError}
            </div>
          )}

          {expenseCategories.length === 0 && !isLoading ? (
            <div className="empty-state">
              <div className="empty-state-title">
                No expense categories available
              </div>
              <p className="empty-state-body">
                Create an Expense category under Transactions → Categories &amp;
                Rules before assigning monthly budget caps.
              </p>
            </div>
          ) : (
            <form onSubmit={handleUpsertBudget} noValidate>
              <div className="form-grid">
                <div className="field">
                  <label htmlFor="budget-category" className="field-label">
                    Expense category
                  </label>
                  <select
                    id="budget-category"
                    className="field-select"
                    value={selectedCategoryId}
                    onChange={(e) => setSelectedCategoryId(e.target.value)}
                    disabled={isSaving || isLoading}
                    aria-invalid={Boolean(fieldErrors.categoryId)}
                  >
                    {expenseCategories.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.name} (
                        {cat.spending_class === "LUXURY"
                          ? "Luxury"
                          : "Essential"}
                        )
                      </option>
                    ))}
                  </select>
                  {fieldErrors.categoryId && (
                    <span className="field-error">
                      {fieldErrors.categoryId}
                    </span>
                  )}
                </div>

                <div className="field">
                  <label htmlFor="budget-limit" className="field-label">
                    Monthly limit ({currencyCode})
                  </label>
                  <input
                    ref={amountInputRef}
                    id="budget-limit"
                    type="text"
                    inputMode="decimal"
                    className="field-input tabular-nums"
                    value={limitInput}
                    onChange={(e) => setLimitInput(e.target.value)}
                    disabled={isSaving || isLoading}
                    aria-invalid={Boolean(fieldErrors.limit)}
                    aria-describedby={
                      fieldErrors.limit ? "budget-limit-error" : undefined
                    }
                    placeholder="e.g., 5000.00"
                    required
                  />
                  {fieldErrors.limit && (
                    <span id="budget-limit-error" className="field-error">
                      {fieldErrors.limit}
                    </span>
                  )}
                </div>

                <div>
                  <button
                    type="submit"
                    className="btn btn-primary"
                    disabled={
                      isSaving || isLoading || expenseCategories.length === 0
                    }
                  >
                    {isSaving ? "Saving cap…" : "Save monthly cap"}
                  </button>
                </div>
              </div>
            </form>
          )}
        </section>

        {/* Budget Utilization Table */}
        <section
          className="surface"
          aria-labelledby="budget-utilization-heading"
        >
          <div className="section-header-row">
            <div>
              <h2 id="budget-utilization-heading">
                Category Utilization ({monthKey})
              </h2>
              <p className="page-subtitle">
                Alerts trigger automatically when category spending reaches 80%
                (Warning) or exceeds 100% (Exceeded).
              </p>
            </div>
          </div>

          {isLoading && (
            <p className="text-secondary" role="status" aria-live="polite">
              Loading budget utilization…
            </p>
          )}

          {!isLoading && loadError && (
            <div className="banner banner-error" role="alert">
              <p>{loadError}</p>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                style={{ marginTop: "var(--space-3)" }}
                onClick={() => void loadBudgetData()}
              >
                Retry
              </button>
            </div>
          )}

          {!isLoading && !loadError && (
            <>
              <div
                className="metric-strip"
                style={{ marginBottom: "var(--space-5)" }}
              >
                <div className="metric-cell">
                  <div className="metric-cell-label">Capped Categories</div>
                  <div className="metric-cell-value">
                    {budgetSummary.cappedCount}
                  </div>
                  <div className="metric-cell-note">
                    of {expenseCategories.length} expense categories
                  </div>
                </div>

                <div className="metric-cell">
                  <div className="metric-cell-label">Total Budgeted Cap</div>
                  <div className="metric-cell-value">
                    {formatMinorToCurrency(
                      budgetSummary.totalCapMinor,
                      currencyCode,
                    )}
                  </div>
                  <div className="metric-cell-note">
                    Across capped categories
                  </div>
                </div>

                <div className="metric-cell">
                  <div className="metric-cell-label">
                    Spent in Capped Categories
                  </div>
                  <div className="metric-cell-value">
                    {formatMinorToCurrency(
                      budgetSummary.totalSpentInCappedMinor,
                      currencyCode,
                    )}
                  </div>
                  <div className="metric-cell-note">Actual ledger expenses</div>
                </div>

                <div className="metric-cell">
                  <div className="metric-cell-label">
                    Remaining Capped Headroom
                  </div>
                  <div
                    className={
                      budgetSummary.remainingCapMinor < 0n
                        ? "metric-cell-value money-negative"
                        : "metric-cell-value money-positive"
                    }
                  >
                    {formatMinorToCurrency(
                      budgetSummary.remainingCapMinor,
                      currencyCode,
                    )}
                  </div>
                  <div className="metric-cell-note">
                    {budgetSummary.remainingCapMinor < 0n
                      ? "Over combined monthly caps"
                      : "Available across capped categories"}
                  </div>
                </div>
              </div>

              {mergedRows.length === 0 ? (
                <div className="empty-state">
                  <div className="empty-state-title">
                    No expense activity or caps for {monthKey}
                  </div>
                  <p className="empty-state-body">
                    Create an expense category and assign a monthly limit above
                    to monitor spending progress.
                  </p>
                </div>
              ) : (
                <div className="table-scroll">
                  <table className="ledger-table responsive-table">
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
                          Actions
                        </th>
                      </tr>
                    </thead>
                    <tbody>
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
                          <tr key={row.key}>
                            <td data-label="Category">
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

                            <td
                              data-label={`Spent (${currencyCode})`}
                              className="col-num"
                            >
                              <strong>
                                {formatMinorToCurrency(
                                  row.spentMinor,
                                  currencyCode,
                                )}
                              </strong>
                            </td>

                            <td data-label="Cap & Headroom" className="col-num">
                              {row.limitMinor !== null ? (
                                <div>
                                  <div>
                                    {formatMinorToCurrency(
                                      row.limitMinor,
                                      currencyCode,
                                    )}
                                  </div>
                                  {remainingMinor !== null && (
                                    <div
                                      className={
                                        remainingMinor < 0n
                                          ? "cell-sub money-negative"
                                          : "cell-sub money-positive"
                                      }
                                    >
                                      {remainingMinor < 0n ? "Over " : "Left "}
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
                                <span className="text-muted">No cap</span>
                              )}
                            </td>

                            <td data-label="Utilization">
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
                                  <span className="tabular-nums text-secondary">
                                    {row.pctUsed}%
                                  </span>
                                </div>
                              ) : (
                                <span className="text-muted">Unbounded</span>
                              )}
                            </td>

                            <td>
                              <span className={badge.className}>
                                {badge.label}
                              </span>
                            </td>

                            <td>
                              {row.categoryId ? (
                                <button
                                  type="button"
                                  className="btn btn-secondary btn-sm"
                                  onClick={() => handleSelectRowForEdit(row)}
                                >
                                  {row.limitMinor !== null
                                    ? "Edit cap"
                                    : "Set cap"}
                                </button>
                              ) : (
                                <span className="field-hint">
                                  Categorize first
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </section>
      </div>
    </div>
  );
}
