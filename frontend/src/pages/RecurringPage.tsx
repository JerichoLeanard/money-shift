import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { accountsApi, type AccountDto } from "../api/accounts.api";
import { categoriesApi, type CategoryDto } from "../api/categories.api";
import { ApiClientError } from "../api/client";
import {
  recurringApi,
  type RecurrenceCadence,
  type RecurringRuleDto,
} from "../api/recurring.api";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { useAuth } from "../context/AuthContext";
import {
  formatMinorToCurrency,
  parseMajorToMinor,
  toBigIntMinor,
} from "../utils/money";

const WEEKDAY_OPTIONS = [
  { value: 1, label: "Monday (1)" },
  { value: 2, label: "Tuesday (2)" },
  { value: 3, label: "Wednesday (3)" },
  { value: 4, label: "Thursday (4)" },
  { value: 5, label: "Friday (5)" },
  { value: 6, label: "Saturday (6)" },
  { value: 7, label: "Sunday (7)" },
];

type StatusFilter = "ALL" | "ACTIVE" | "PAUSED";

function getTodayIsoDate(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function formatCadenceSchedule(
  cadence: RecurrenceCadence,
  anchorDay: number,
): string {
  if (cadence === "MONTHLY") {
    return `Monthly · Day ${anchorDay}`;
  }
  const weekday =
    WEEKDAY_OPTIONS.find((w) => w.value === anchorDay)?.label.split(" ")[0] ??
    `Day ${anchorDay}`;
  return cadence === "WEEKLY" ? `Weekly · ${weekday}` : `Biweekly · ${weekday}`;
}

function formatMajorFromMinor(minor: number): string {
  const abs = Math.abs(minor);
  const whole = Math.floor(abs / 100);
  const frac = String(abs % 100).padStart(2, "0");
  return `${whole}.${frac}`;
}

export function RecurringPage() {
  const { user } = useAuth();
  const currencyCode = user?.currency_code ?? "PHP";

  const [rules, setRules] = useState<RecurringRuleDto[]>([]);
  const [accounts, setAccounts] = useState<AccountDto[]>([]);
  const [categories, setCategories] = useState<CategoryDto[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Compact filter bar state
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("ALL");
  const [searchQuery, setSearchQuery] = useState("");

  // Create rule modal state
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const createDialogRef = useRef<HTMLDialogElement | null>(null);

  // Materialize state
  const [isMaterializing, setIsMaterializing] = useState(false);
  const [materializeStatus, setMaterializeStatus] = useState<string | null>(
    null,
  );
  const [materializeError, setMaterializeError] = useState<string | null>(null);

  // Create rule form state
  const [ruleType, setRuleType] = useState<"INCOME" | "EXPENSE">("EXPENSE");
  const [accountId, setAccountId] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [description, setDescription] = useState("");
  const [amountInput, setAmountInput] = useState("");
  const [cadence, setCadence] = useState<RecurrenceCadence>("MONTHLY");
  const [anchorDayInput, setAnchorDayInput] = useState("15");
  const [startDate, setStartDate] = useState(getTodayIsoDate);
  const [endDate, setEndDate] = useState("");
  const [createFieldErrors, setCreateFieldErrors] = useState<
    Record<string, string>
  >({});
  const [createError, setCreateError] = useState<string | null>(null);
  const [createSuccess, setCreateSuccess] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);

  // Inline edit state
  const [editingRule, setEditingRule] = useState<RecurringRuleDto | null>(null);
  const [editDescription, setEditDescription] = useState("");
  const [editAmountInput, setEditAmountInput] = useState("");
  const [editAnchorDayInput, setEditAnchorDayInput] = useState("1");
  const [editEndDate, setEditEndDate] = useState("");
  const [editIsActive, setEditIsActive] = useState(true);
  const [editError, setEditError] = useState<string | null>(null);
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  // Delete confirmation dialog state
  const [pendingDeleteRule, setPendingDeleteRule] =
    useState<RecurringRuleDto | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const [rulesRes, accountsRes, categoriesRes] = await Promise.all([
        recurringApi.list(),
        accountsApi.list(),
        categoriesApi.listCategories(),
      ]);
      setRules(rulesRes.rules);
      setAccounts(accountsRes.accounts);
      setCategories(categoriesRes.categories);

      setAccountId((prev) =>
        prev && accountsRes.accounts.some((a) => a.id === prev)
          ? prev
          : (accountsRes.accounts[0]?.id ?? ""),
      );
    } catch (err: unknown) {
      setLoadError(
        err instanceof ApiClientError
          ? err.message
          : "Unable to load recurring rules right now.",
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    const dialog = createDialogRef.current;
    if (!dialog) return;

    if (createModalOpen) {
      setCreateFieldErrors({});
      setCreateError(null);
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [createModalOpen]);

  const compatibleCategories = useMemo(
    () => categories.filter((c) => c.kind === ruleType),
    [categories, ruleType],
  );

  useEffect(() => {
    setCategoryId((prev) =>
      prev && compatibleCategories.some((c) => c.id === prev)
        ? prev
        : (compatibleCategories[0]?.id ?? ""),
    );
  }, [compatibleCategories]);

  useEffect(() => {
    const onFab = (event: Event) => {
      event.preventDefault();
      setCreateSuccess(null);
      setCreateModalOpen(true);
    };
    window.addEventListener("money-shift:fab", onFab);
    return () => window.removeEventListener("money-shift:fab", onFab);
  }, []);

  const activeTotals = useMemo(() => {
    let income = 0n;
    let expense = 0n;
    let count = 0;
    for (const r of rules) {
      if (!r.is_active) continue;
      count += 1;
      const amt = toBigIntMinor(r.amount_minor);
      if (r.type === "INCOME") income += amt;
      else expense += amt;
    }
    return { income, expense, net: income - expense, count };
  }, [rules]);

  const filteredRules = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return rules.filter((r) => {
      if (statusFilter === "ACTIVE" && !r.is_active) return false;
      if (statusFilter === "PAUSED" && r.is_active) return false;
      if (
        q &&
        !r.description.toLowerCase().includes(q) &&
        !r.account_name.toLowerCase().includes(q) &&
        !r.category_name.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [rules, statusFilter, searchQuery]);

  function handleCadenceChange(nextCadence: RecurrenceCadence) {
    setCadence(nextCadence);
    setAnchorDayInput(nextCadence === "MONTHLY" ? "15" : "1");
  }

  async function handleMaterialize() {
    setMaterializeStatus(null);
    setMaterializeError(null);
    setIsMaterializing(true);

    try {
      const res = await recurringApi.materialize();
      const summary =
        res.materialized === 0
          ? `Up to date through ${res.upToDate}: no new due entries (${res.skippedExisting} already posted).`
          : `Materialized ${res.materialized} due entry/entries through ${res.upToDate} (${res.skippedExisting} already posted skipped).`;
      setMaterializeStatus(summary);
      await loadAll();
    } catch (err: unknown) {
      setMaterializeError(
        err instanceof ApiClientError
          ? err.message
          : "Unable to materialize recurring entries right now.",
      );
    } finally {
      setIsMaterializing(false);
    }
  }

  async function handleCreateSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCreateError(null);
    setCreateSuccess(null);

    const nextErrors: Record<string, string> = {};
    if (!accountId) nextErrors.accountId = "Select an account.";
    if (!categoryId) nextErrors.categoryId = "Select a category.";

    const trimmedDesc = description.trim();
    if (!trimmedDesc) nextErrors.description = "Description is required.";

    const parsedAmount = parseMajorToMinor(amountInput, {
      allowNegative: false,
      allowZero: false,
    });
    if (!parsedAmount.ok) nextErrors.amount = parsedAmount.error;

    const maxDay = cadence === "MONTHLY" ? 31 : 7;
    const trimmedDay = anchorDayInput.trim();
    const anchorDay = /^\d+$/.test(trimmedDay) ? Number(trimmedDay) : NaN;
    if (!Number.isInteger(anchorDay) || anchorDay < 1 || anchorDay > maxDay) {
      nextErrors.anchorDay =
        cadence === "MONTHLY"
          ? "Enter a day of the month between 1 and 31."
          : "Select a weekday between Monday (1) and Sunday (7).";
    }

    if (!startDate) nextErrors.startDate = "Start date is required.";
    if (endDate && startDate && endDate < startDate) {
      nextErrors.endDate = "End date cannot be earlier than start date.";
    }

    if (Object.keys(nextErrors).length > 0 || !parsedAmount.ok) {
      setCreateFieldErrors(nextErrors);
      return;
    }

    setCreateFieldErrors({});
    setIsCreating(true);

    try {
      await recurringApi.create({
        accountId,
        categoryId,
        type: ruleType,
        amountMinor: parsedAmount.minor,
        description: trimmedDesc,
        cadence,
        anchorDay,
        startDate,
        endDate: endDate || null,
      });

      setDescription("");
      setAmountInput("");
      setEndDate("");
      setCreateSuccess(`Recurring rule "${trimmedDesc}" created.`);
      setCreateModalOpen(false);
      await loadAll();
    } catch (err: unknown) {
      if (err instanceof ApiClientError) {
        const mapped: Record<string, string> = {};
        for (const item of err.details) {
          if (item.field) mapped[item.field] = item.reason;
        }
        setCreateFieldErrors(mapped);
        setCreateError(err.message);
      } else {
        setCreateError("Unable to create recurring rule right now.");
      }
    } finally {
      setIsCreating(false);
    }
  }

  function startEditing(rule: RecurringRuleDto) {
    setEditingRule(rule);
    setEditDescription(rule.description);
    setEditAmountInput(formatMajorFromMinor(rule.amount_minor));
    setEditAnchorDayInput(String(rule.anchor_day));
    setEditEndDate(rule.end_date ?? "");
    setEditIsActive(rule.is_active);
    setEditError(null);
  }

  function cancelEditing() {
    setEditingRule(null);
    setEditError(null);
  }

  async function handleSaveEdit(rule: RecurringRuleDto) {
    const trimmedDesc = editDescription.trim();
    if (!trimmedDesc) {
      setEditError("Description cannot be empty.");
      return;
    }

    const parsedAmount = parseMajorToMinor(editAmountInput, {
      allowNegative: false,
      allowZero: false,
    });
    if (!parsedAmount.ok) {
      setEditError(parsedAmount.error);
      return;
    }

    const maxDay = rule.cadence === "MONTHLY" ? 31 : 7;
    const trimmedDay = editAnchorDayInput.trim();
    const anchorDay = /^\d+$/.test(trimmedDay) ? Number(trimmedDay) : NaN;
    if (!Number.isInteger(anchorDay) || anchorDay < 1 || anchorDay > maxDay) {
      setEditError(
        rule.cadence === "MONTHLY"
          ? "Anchor day must be between 1 and 31."
          : "Anchor weekday must be between 1 and 7.",
      );
      return;
    }

    if (editEndDate && editEndDate < rule.start_date) {
      setEditError(
        `End date cannot be earlier than start date (${rule.start_date}).`,
      );
      return;
    }

    setIsSavingEdit(true);
    setEditError(null);

    try {
      await recurringApi.update(rule.id, {
        description: trimmedDesc,
        amountMinor: parsedAmount.minor,
        anchorDay,
        endDate: editEndDate || null,
        isActive: editIsActive,
      });
      setEditingRule(null);
      await loadAll();
    } catch (err: unknown) {
      setEditError(
        err instanceof ApiClientError
          ? err.message
          : "Unable to update recurring rule.",
      );
    } finally {
      setIsSavingEdit(false);
    }
  }

  async function handleConfirmDelete() {
    if (!pendingDeleteRule) return;
    setIsDeleting(true);
    setDeleteError(null);

    try {
      await recurringApi.remove(pendingDeleteRule.id);
      setPendingDeleteRule(null);
      await loadAll();
    } catch (err: unknown) {
      setPendingDeleteRule(null);
      setDeleteError(
        err instanceof ApiClientError
          ? err.message
          : "Unable to delete recurring rule.",
      );
    } finally {
      setIsDeleting(false);
    }
  }

  return (
    <div>
      <header className="page-header">
        <div>
          <h1>Recurring</h1>
          <p className="page-subtitle">
            Manage scheduled income and bills, and post due entries into your
            ledger.
          </p>
        </div>

        <div className="inline-actions">
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              setCreateSuccess(null);
              setCreateModalOpen(true);
            }}
          >
            + Add Rule
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            disabled={isLoading || isMaterializing || rules.length === 0}
            onClick={() => void handleMaterialize()}
          >
            {isMaterializing ? "Posting…" : "Materialize due"}
          </button>
        </div>
      </header>

      <div className="section-stack">
        {!isLoading && !loadError && (
          <section
            className="bento-hero bento-hero-teal"
            aria-label="Active recurring summary"
          >
            <div className="bento-kicker">ACTIVE SCHEDULED NET</div>
            <div
              className={
                activeTotals.net < 0n
                  ? "bento-hero-value money-negative"
                  : "bento-hero-value money-positive"
              }
            >
              {formatMinorToCurrency(activeTotals.net, currencyCode, {
                showPlusSign: true,
              })}
            </div>
            <p className="bento-hero-caption tabular-nums">
              {activeTotals.count} active rule(s) · Income{" "}
              <strong className="money-positive">
                {formatMinorToCurrency(activeTotals.income, currencyCode)}
              </strong>{" "}
              · Bills{" "}
              <strong className="money-negative">
                {formatMinorToCurrency(activeTotals.expense, currencyCode)}
              </strong>
            </p>
          </section>
        )}
        {createSuccess && (
          <div className="banner banner-success" role="status">
            {createSuccess}
          </div>
        )}

        {materializeStatus && (
          <div className="banner banner-success" role="status">
            {materializeStatus}
          </div>
        )}

        {materializeError && (
          <div className="banner banner-error" role="alert">
            {materializeError}
          </div>
        )}

        {deleteError && (
          <div className="banner banner-error" role="alert">
            {deleteError}
          </div>
        )}

        <section
          className="surface surface-mobile-flat"
          aria-labelledby="recurring-rules-heading"
        >
          <div
            className="section-header-row"
            style={{ marginBottom: "var(--space-3)" }}
          >
            <div>
              <h2 id="recurring-rules-heading">Scheduled Rules</h2>
              <p className="page-subtitle">
                Active rules feed into your 3/6/12-month cashflow forecast.
              </p>
            </div>
          </div>

          {/* Compact Filter Bar */}
          <div className="toolbar-row">
            <div
              className="segmented-toggle"
              role="group"
              aria-label="Filter recurring rules by status"
            >
              <button
                type="button"
                className="segmented-btn"
                aria-pressed={statusFilter === "ALL"}
                onClick={() => setStatusFilter("ALL")}
              >
                All ({rules.length})
              </button>
              <button
                type="button"
                className="segmented-btn"
                aria-pressed={statusFilter === "ACTIVE"}
                onClick={() => setStatusFilter("ACTIVE")}
              >
                Active
              </button>
              <button
                type="button"
                className="segmented-btn"
                aria-pressed={statusFilter === "PAUSED"}
                onClick={() => setStatusFilter("PAUSED")}
              >
                Paused
              </button>
            </div>

            <div className="toolbar-search">
              <label htmlFor="rec-search" className="sr-only">
                Search recurring rules
              </label>
              <input
                id="rec-search"
                type="search"
                className="field-input"
                placeholder="Search rule, wallet, or category…"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>
          </div>

          {isLoading && (
            <p className="text-secondary" role="status" aria-live="polite">
              Loading recurring rules…
            </p>
          )}

          {!isLoading && loadError && (
            <div className="banner banner-error" role="alert">
              <p>{loadError}</p>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                style={{ marginTop: "var(--space-3)" }}
                onClick={() => void loadAll()}
              >
                Retry
              </button>
            </div>
          )}

          {!isLoading && !loadError && filteredRules.length === 0 && (
            <div className="empty-state">
              <div className="empty-state-title">
                {rules.length === 0
                  ? "No recurring rules configured"
                  : "No matching recurring rules"}
              </div>
              <p className="empty-state-body">
                {rules.length === 0
                  ? "Click + Add Rule above to schedule recurring salary, rent, subscriptions, or utility bills."
                  : "Try switching the status filter or clearing your search query."}
              </p>
            </div>
          )}

          {!isLoading && !loadError && filteredRules.length > 0 && (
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

              {/* Desktop Table */}
              <div className="desktop-only">
                <table className="ledger-table">
                  <thead>
                    <tr>
                      <th scope="col">Rule</th>
                      <th scope="col">Account &amp; Category</th>
                      <th scope="col">Schedule</th>
                      <th scope="col" className="col-num">
                        Amount ({currencyCode})
                      </th>
                      <th scope="col" className="col-num">
                        Actions
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredRules.map((rule) => {
                      const isEditing = editingRule?.id === rule.id;
                      const isIncome = rule.type === "INCOME";

                      return (
                        <tr key={rule.id}>
                          <td>
                            {isEditing ? (
                              <div
                                className="form-stack"
                                style={{ gap: "var(--space-2)" }}
                              >
                                <input
                                  type="text"
                                  className="field-input"
                                  aria-label={`Edit description for ${rule.description}`}
                                  value={editDescription}
                                  onChange={(e) =>
                                    setEditDescription(e.target.value)
                                  }
                                  disabled={isSavingEdit}
                                />
                                <label
                                  className="inline-actions"
                                  style={{ fontSize: "var(--text-label)" }}
                                >
                                  <input
                                    type="checkbox"
                                    checked={editIsActive}
                                    onChange={(e) =>
                                      setEditIsActive(e.target.checked)
                                    }
                                    disabled={isSavingEdit}
                                  />
                                  <span>Active</span>
                                </label>
                              </div>
                            ) : (
                              <div>
                                <div className="cell-primary">
                                  {rule.description}
                                </div>
                                <div className="cell-meta-row">
                                  <span
                                    className={
                                      rule.is_active
                                        ? "badge badge-essential"
                                        : "badge"
                                    }
                                  >
                                    {rule.is_active ? "Active" : "Paused"}
                                  </span>
                                </div>
                              </div>
                            )}
                          </td>

                          <td>
                            <div>{rule.account_name}</div>
                            <div className="cell-meta-row">
                              <span className="cell-sub">
                                {rule.category_name}
                              </span>
                              {rule.spending_class === "ESSENTIAL" && (
                                <span className="badge badge-essential">
                                  Essential
                                </span>
                              )}
                              {rule.spending_class === "LUXURY" && (
                                <span className="badge badge-luxury">
                                  Luxury
                                </span>
                              )}
                            </div>
                          </td>

                          <td>
                            {isEditing ? (
                              <div
                                className="form-stack"
                                style={{ gap: "var(--space-2)" }}
                              >
                                {rule.cadence === "MONTHLY" ? (
                                  <input
                                    type="text"
                                    inputMode="numeric"
                                    className="field-input tabular-nums"
                                    aria-label="Edit monthly anchor day (1 to 31)"
                                    value={editAnchorDayInput}
                                    onChange={(e) =>
                                      setEditAnchorDayInput(e.target.value)
                                    }
                                    disabled={isSavingEdit}
                                    style={{ maxWidth: "100px" }}
                                  />
                                ) : (
                                  <select
                                    className="field-select"
                                    aria-label="Edit anchor weekday"
                                    value={editAnchorDayInput}
                                    onChange={(e) =>
                                      setEditAnchorDayInput(e.target.value)
                                    }
                                    disabled={isSavingEdit}
                                  >
                                    {WEEKDAY_OPTIONS.map((w) => (
                                      <option
                                        key={w.value}
                                        value={String(w.value)}
                                      >
                                        {w.label}
                                      </option>
                                    ))}
                                  </select>
                                )}
                                <input
                                  type="date"
                                  className="field-input tabular-nums"
                                  aria-label="Edit optional end date"
                                  value={editEndDate}
                                  onChange={(e) =>
                                    setEditEndDate(e.target.value)
                                  }
                                  disabled={isSavingEdit}
                                />
                              </div>
                            ) : (
                              <div>
                                <div>
                                  {formatCadenceSchedule(
                                    rule.cadence,
                                    rule.anchor_day,
                                  )}
                                </div>
                                <div className="cell-sub tabular-nums">
                                  From {rule.start_date}
                                  {rule.end_date
                                    ? ` · Until ${rule.end_date}`
                                    : ""}
                                </div>
                              </div>
                            )}
                          </td>

                          <td
                            className={
                              isIncome
                                ? "col-num money-nowrap money-positive"
                                : "col-num money-nowrap money-negative"
                            }
                          >
                            {isEditing ? (
                              <input
                                type="text"
                                inputMode="decimal"
                                className="field-input tabular-nums"
                                aria-label={`Edit amount for ${rule.description}`}
                                value={editAmountInput}
                                onChange={(e) =>
                                  setEditAmountInput(e.target.value)
                                }
                                disabled={isSavingEdit}
                                style={{
                                  maxWidth: "130px",
                                  textAlign: "right",
                                }}
                              />
                            ) : (
                              <strong>
                                {formatMinorToCurrency(
                                  isIncome
                                    ? rule.amount_minor
                                    : -rule.amount_minor,
                                  currencyCode,
                                  { showPlusSign: true },
                                )}
                              </strong>
                            )}
                          </td>

                          <td className="col-num">
                            {isEditing ? (
                              <div
                                className="inline-actions"
                                style={{ justifyContent: "flex-end" }}
                              >
                                <button
                                  type="button"
                                  className="btn btn-primary btn-sm"
                                  disabled={isSavingEdit}
                                  onClick={() => void handleSaveEdit(rule)}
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
                              <div
                                className="inline-actions"
                                style={{ justifyContent: "flex-end" }}
                              >
                                <button
                                  type="button"
                                  className="btn btn-secondary btn-sm"
                                  onClick={() => startEditing(rule)}
                                >
                                  Edit
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-secondary btn-sm"
                                  onClick={() => {
                                    setDeleteError(null);
                                    setPendingDeleteRule(rule);
                                  }}
                                >
                                  Delete
                                </button>
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Dedicated Mobile Card List */}
              <div className="mobile-only card-list">
                {filteredRules.map((rule) => {
                  const isEditing = editingRule?.id === rule.id;
                  const isIncome = rule.type === "INCOME";

                  if (isEditing) {
                    return (
                      <article key={rule.id} className="data-card">
                        <div className="form-stack">
                          <div className="field">
                            <label className="field-label">Description</label>
                            <input
                              type="text"
                              className="field-input"
                              value={editDescription}
                              onChange={(e) =>
                                setEditDescription(e.target.value)
                              }
                              disabled={isSavingEdit}
                            />
                          </div>

                          <div className="form-grid">
                            <div className="field">
                              <label className="field-label">
                                Amount ({currencyCode})
                              </label>
                              <input
                                type="text"
                                inputMode="decimal"
                                className="field-input tabular-nums"
                                value={editAmountInput}
                                onChange={(e) =>
                                  setEditAmountInput(e.target.value)
                                }
                                disabled={isSavingEdit}
                              />
                            </div>

                            <div className="field">
                              <label className="field-label">
                                {rule.cadence === "MONTHLY"
                                  ? "Day (1–31)"
                                  : "Weekday"}
                              </label>
                              {rule.cadence === "MONTHLY" ? (
                                <input
                                  type="text"
                                  inputMode="numeric"
                                  className="field-input tabular-nums"
                                  value={editAnchorDayInput}
                                  onChange={(e) =>
                                    setEditAnchorDayInput(e.target.value)
                                  }
                                  disabled={isSavingEdit}
                                />
                              ) : (
                                <select
                                  className="field-select"
                                  value={editAnchorDayInput}
                                  onChange={(e) =>
                                    setEditAnchorDayInput(e.target.value)
                                  }
                                  disabled={isSavingEdit}
                                >
                                  {WEEKDAY_OPTIONS.map((w) => (
                                    <option
                                      key={w.value}
                                      value={String(w.value)}
                                    >
                                      {w.label}
                                    </option>
                                  ))}
                                </select>
                              )}
                            </div>
                          </div>

                          <div className="field">
                            <label className="field-label">
                              End date (optional)
                            </label>
                            <input
                              type="date"
                              className="field-input tabular-nums"
                              value={editEndDate}
                              onChange={(e) => setEditEndDate(e.target.value)}
                              disabled={isSavingEdit}
                            />
                          </div>

                          <label className="inline-actions">
                            <input
                              type="checkbox"
                              checked={editIsActive}
                              onChange={(e) =>
                                setEditIsActive(e.target.checked)
                              }
                              disabled={isSavingEdit}
                            />
                            <span>Rule is active</span>
                          </label>
                        </div>

                        <div className="data-card-actions">
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            disabled={isSavingEdit}
                            onClick={cancelEditing}
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            disabled={isSavingEdit}
                            onClick={() => void handleSaveEdit(rule)}
                          >
                            {isSavingEdit ? "Saving…" : "Save"}
                          </button>
                        </div>
                      </article>
                    );
                  }

                  return (
                    <article key={rule.id} className="data-card">
                      {/* Row 1: Rule Name + Status Pill on left; bold signed amount on right */}
                      <div className="data-card-top">
                        <div
                          className="inline-actions"
                          style={{ minWidth: 0, gap: "var(--space-2)" }}
                        >
                          <span className="data-card-title">
                            {rule.description}
                          </span>
                          <span
                            className={
                              rule.is_active ? "badge badge-essential" : "badge"
                            }
                          >
                            {rule.is_active ? "Active" : "Paused"}
                          </span>
                        </div>

                        <div
                          className={
                            isIncome
                              ? "data-card-amount money-positive"
                              : "data-card-amount money-negative"
                          }
                        >
                          {formatMinorToCurrency(
                            isIncome ? rule.amount_minor : -rule.amount_minor,
                            currencyCode,
                            { showPlusSign: true },
                          )}
                        </div>
                      </div>

                      {/* Row 2: Account · Category · Essential/Luxury + Cadence */}
                      <div className="data-card-meta">
                        <span>{rule.account_name}</span>
                        <span>·</span>
                        <span>{rule.category_name}</span>
                        {rule.spending_class === "ESSENTIAL" && (
                          <span className="badge badge-essential">
                            Essential
                          </span>
                        )}
                        {rule.spending_class === "LUXURY" && (
                          <span className="badge badge-luxury">Luxury</span>
                        )}
                        <span>·</span>
                        <span>
                          {formatCadenceSchedule(rule.cadence, rule.anchor_day)}
                        </span>
                      </div>

                      {/* Row 3: Cleanly aligned Edit / Delete actions */}
                      <div className="data-card-actions">
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => startEditing(rule)}
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => {
                            setDeleteError(null);
                            setPendingDeleteRule(rule);
                          }}
                        >
                          Delete
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            </>
          )}
        </section>
      </div>

      {/* Progressive Disclosure Modal: Add Recurring Rule */}
      <dialog
        ref={createDialogRef}
        className="ledger-dialog"
        style={{ width: "min(540px, calc(100vw - 32px))" }}
        onClose={() => setCreateModalOpen(false)}
        aria-labelledby="create-rule-modal-title"
      >
        <div className="dialog-body">
          <div className="modal-header">
            <div>
              <h2 id="create-rule-modal-title">Add Recurring Rule</h2>
              <p className="field-hint">
                Monthly anchor days clamp automatically (e.g. day 31 → Feb
                28/29).
              </p>
            </div>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setCreateModalOpen(false)}
              disabled={isCreating}
            >
              Close
            </button>
          </div>

          {createError && (
            <div
              className="banner banner-error"
              role="alert"
              style={{ marginBottom: "var(--space-4)" }}
            >
              {createError}
            </div>
          )}

          {accounts.length === 0 || categories.length === 0 ? (
            <div className="empty-state">
              <div className="empty-state-title">
                Wallets and categories required
              </div>
              <p className="empty-state-body">
                Ensure you have at least one wallet and category before creating
                recurring rules.
              </p>
            </div>
          ) : (
            <form
              className="form-stack"
              onSubmit={handleCreateSubmit}
              noValidate
            >
              <div className="form-grid">
                <div className="field">
                  <label htmlFor="rec-type" className="field-label">
                    Type
                  </label>
                  <select
                    id="rec-type"
                    className="field-select"
                    value={ruleType}
                    onChange={(e) =>
                      setRuleType(e.target.value as "INCOME" | "EXPENSE")
                    }
                    disabled={isCreating}
                  >
                    <option value="EXPENSE">Expense</option>
                    <option value="INCOME">Income</option>
                  </select>
                </div>

                <div className="field">
                  <label htmlFor="rec-account" className="field-label">
                    Wallet
                  </label>
                  <select
                    id="rec-account"
                    className="field-select"
                    value={accountId}
                    onChange={(e) => setAccountId(e.target.value)}
                    disabled={isCreating}
                    aria-invalid={Boolean(createFieldErrors.accountId)}
                  >
                    {accounts.map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        {acc.name}
                      </option>
                    ))}
                  </select>
                  {createFieldErrors.accountId && (
                    <span className="field-error">
                      {createFieldErrors.accountId}
                    </span>
                  )}
                </div>
              </div>

              <div className="form-grid">
                <div className="field">
                  <label htmlFor="rec-category" className="field-label">
                    Category
                  </label>
                  <select
                    id="rec-category"
                    className="field-select"
                    value={categoryId}
                    onChange={(e) => setCategoryId(e.target.value)}
                    disabled={isCreating || compatibleCategories.length === 0}
                    aria-invalid={Boolean(createFieldErrors.categoryId)}
                  >
                    {compatibleCategories.length === 0 ? (
                      <option value="">
                        No {ruleType.toLowerCase()} categories
                      </option>
                    ) : (
                      compatibleCategories.map((cat) => (
                        <option key={cat.id} value={cat.id}>
                          {cat.name}
                        </option>
                      ))
                    )}
                  </select>
                  {createFieldErrors.categoryId && (
                    <span className="field-error">
                      {createFieldErrors.categoryId}
                    </span>
                  )}
                </div>

                <div className="field">
                  <label htmlFor="rec-amount" className="field-label">
                    Amount ({currencyCode})
                  </label>
                  <input
                    id="rec-amount"
                    type="text"
                    inputMode="decimal"
                    className="field-input tabular-nums"
                    value={amountInput}
                    onChange={(e) => setAmountInput(e.target.value)}
                    disabled={isCreating}
                    aria-invalid={Boolean(createFieldErrors.amount)}
                    placeholder="0.00"
                    required
                  />
                  {createFieldErrors.amount && (
                    <span className="field-error">
                      {createFieldErrors.amount}
                    </span>
                  )}
                </div>
              </div>

              <div className="field">
                <label htmlFor="rec-description" className="field-label">
                  Description
                </label>
                <input
                  id="rec-description"
                  type="text"
                  className="field-input"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  disabled={isCreating}
                  aria-invalid={Boolean(createFieldErrors.description)}
                  placeholder="e.g., Internet Fiber Plan"
                  required
                />
                {createFieldErrors.description && (
                  <span className="field-error">
                    {createFieldErrors.description}
                  </span>
                )}
              </div>

              <div className="form-grid">
                <div className="field">
                  <label htmlFor="rec-cadence" className="field-label">
                    Cadence
                  </label>
                  <select
                    id="rec-cadence"
                    className="field-select"
                    value={cadence}
                    onChange={(e) =>
                      handleCadenceChange(e.target.value as RecurrenceCadence)
                    }
                    disabled={isCreating}
                  >
                    <option value="MONTHLY">Monthly</option>
                    <option value="BIWEEKLY">Biweekly</option>
                    <option value="WEEKLY">Weekly</option>
                  </select>
                </div>

                <div className="field">
                  <label htmlFor="rec-anchor" className="field-label">
                    {cadence === "MONTHLY" ? "Day of month (1–31)" : "Weekday"}
                  </label>
                  {cadence === "MONTHLY" ? (
                    <input
                      id="rec-anchor"
                      type="text"
                      inputMode="numeric"
                      className="field-input tabular-nums"
                      value={anchorDayInput}
                      onChange={(e) => setAnchorDayInput(e.target.value)}
                      disabled={isCreating}
                      aria-invalid={Boolean(createFieldErrors.anchorDay)}
                    />
                  ) : (
                    <select
                      id="rec-anchor"
                      className="field-select"
                      value={anchorDayInput}
                      onChange={(e) => setAnchorDayInput(e.target.value)}
                      disabled={isCreating}
                    >
                      {WEEKDAY_OPTIONS.map((w) => (
                        <option key={w.value} value={String(w.value)}>
                          {w.label}
                        </option>
                      ))}
                    </select>
                  )}
                  {createFieldErrors.anchorDay && (
                    <span className="field-error">
                      {createFieldErrors.anchorDay}
                    </span>
                  )}
                </div>
              </div>

              <div className="form-grid">
                <div className="field">
                  <label htmlFor="rec-start" className="field-label">
                    Start date
                  </label>
                  <input
                    id="rec-start"
                    type="date"
                    className="field-input tabular-nums"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    disabled={isCreating}
                    aria-invalid={Boolean(createFieldErrors.startDate)}
                    required
                  />
                  {createFieldErrors.startDate && (
                    <span className="field-error">
                      {createFieldErrors.startDate}
                    </span>
                  )}
                </div>

                <div className="field">
                  <label htmlFor="rec-end" className="field-label">
                    End date (optional)
                  </label>
                  <input
                    id="rec-end"
                    type="date"
                    className="field-input tabular-nums"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    disabled={isCreating}
                    aria-invalid={Boolean(createFieldErrors.endDate)}
                  />
                  {createFieldErrors.endDate && (
                    <span className="field-error">
                      {createFieldErrors.endDate}
                    </span>
                  )}
                </div>
              </div>

              <div className="dialog-actions">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setCreateModalOpen(false)}
                  disabled={isCreating}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={isCreating || compatibleCategories.length === 0}
                >
                  {isCreating ? "Saving…" : "Create rule"}
                </button>
              </div>
            </form>
          )}
        </div>
      </dialog>

      <ConfirmDialog
        open={pendingDeleteRule !== null}
        title="Delete recurring rule?"
        description={
          pendingDeleteRule
            ? `Are you sure you want to delete "${pendingDeleteRule.description}"? Future scheduled entries and forecast projections for this rule will stop, while already-materialized ledger transactions will remain unchanged.`
            : ""
        }
        confirmLabel="Delete rule"
        isDestructive
        isBusy={isDeleting}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setPendingDeleteRule(null)}
      />
    </div>
  );
}
