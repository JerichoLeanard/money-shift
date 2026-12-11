import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  categoriesApi,
  type CategorizationRuleDto,
  type CategoryDto,
  type CategoryKind,
  type SpendingClass,
} from "../api/categories.api";
import { ApiClientError } from "../api/client";
import { ConfirmDialog } from "./ConfirmDialog";

type PendingDeleteTarget =
  | { kind: "category"; id: string; label: string }
  | { kind: "rule"; id: string; label: string }
  | null;

export function CategoriesRulesPanel() {
  const [categories, setCategories] = useState<CategoryDto[]>([]);
  const [rules, setRules] = useState<CategorizationRuleDto[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Create category form state
  const [catName, setCatName] = useState("");
  const [catKind, setCatKind] = useState<CategoryKind>("EXPENSE");
  const [spendingClass, setSpendingClass] =
    useState<SpendingClass>("ESSENTIAL");
  const [catFieldErrors, setCatFieldErrors] = useState<Record<string, string>>(
    {},
  );
  const [catError, setCatError] = useState<string | null>(null);
  const [catSuccess, setCatSuccess] = useState<string | null>(null);
  const [isCreatingCat, setIsCreatingCat] = useState(false);

  // Create rule form state
  const [matchKeyword, setMatchKeyword] = useState("");
  const [ruleCategoryId, setRuleCategoryId] = useState("");
  const [priorityInput, setPriorityInput] = useState("50");
  const [ruleFieldErrors, setRuleFieldErrors] = useState<
    Record<string, string>
  >({});
  const [ruleError, setRuleError] = useState<string | null>(null);
  const [ruleSuccess, setRuleSuccess] = useState<string | null>(null);
  const [isCreatingRule, setIsCreatingRule] = useState(false);

  // Delete confirmation dialog state
  const [pendingDelete, setPendingDelete] = useState<PendingDeleteTarget>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const [catRes, ruleRes] = await Promise.all([
        categoriesApi.listCategories(),
        categoriesApi.listRules(),
      ]);
      setCategories(catRes.categories);
      setRules(ruleRes.rules);
      setRuleCategoryId((prev) =>
        prev && catRes.categories.some((c) => c.id === prev)
          ? prev
          : (catRes.categories[0]?.id ?? ""),
      );
    } catch (err: unknown) {
      if (err instanceof ApiClientError) {
        setLoadError(err.message);
      } else {
        setLoadError("Unable to load categories and categorization rules.");
      }
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  async function handleCreateCategory(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCatError(null);
    setCatSuccess(null);

    const trimmedName = catName.trim();
    if (!trimmedName) {
      setCatFieldErrors({ name: "Category name is required." });
      return;
    }

    setCatFieldErrors({});
    setIsCreatingCat(true);

    try {
      await categoriesApi.createCategory({
        name: trimmedName,
        kind: catKind,
        spendingClass: catKind === "EXPENSE" ? spendingClass : null,
      });
      setCatName("");
      setCatKind("EXPENSE");
      setSpendingClass("ESSENTIAL");
      setCatSuccess(`Category "${trimmedName}" added.`);
      await loadData();
    } catch (err: unknown) {
      if (err instanceof ApiClientError) {
        const mapped: Record<string, string> = {};
        for (const item of err.details) {
          if (item.field) mapped[item.field] = item.reason;
        }
        setCatFieldErrors(mapped);
        setCatError(err.message);
      } else {
        setCatError("Unable to create category right now.");
      }
    } finally {
      setIsCreatingCat(false);
    }
  }

  async function handleCreateRule(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setRuleError(null);
    setRuleSuccess(null);

    const nextErrors: Record<string, string> = {};
    const trimmedKeyword = matchKeyword.trim();
    if (!trimmedKeyword) {
      nextErrors.matchKeyword = "Merchant keyword is required.";
    }
    if (!ruleCategoryId) {
      nextErrors.categoryId = "Select a target category.";
    }

    const trimmedPriority = priorityInput.trim();
    const priorityNum = /^\d+$/.test(trimmedPriority)
      ? Number(trimmedPriority)
      : NaN;
    if (
      !Number.isInteger(priorityNum) ||
      priorityNum < 1 ||
      priorityNum > 10000
    ) {
      nextErrors.priority = "Enter a whole number between 1 and 10,000.";
    }

    if (Object.keys(nextErrors).length > 0) {
      setRuleFieldErrors(nextErrors);
      return;
    }

    setRuleFieldErrors({});
    setIsCreatingRule(true);

    try {
      await categoriesApi.createRule({
        matchKeyword: trimmedKeyword,
        categoryId: ruleCategoryId,
        priority: priorityNum,
      });
      setMatchKeyword("");
      setPriorityInput("50");
      setRuleSuccess(`Rule for "${trimmedKeyword}" added.`);
      await loadData();
    } catch (err: unknown) {
      if (err instanceof ApiClientError) {
        const mapped: Record<string, string> = {};
        for (const item of err.details) {
          if (item.field) mapped[item.field] = item.reason;
        }
        setRuleFieldErrors(mapped);
        setRuleError(err.message);
      } else {
        setRuleError("Unable to create categorization rule right now.");
      }
    } finally {
      setIsCreatingRule(false);
    }
  }

  async function handleConfirmDelete() {
    if (!pendingDelete) return;
    setIsDeleting(true);
    setDeleteError(null);

    try {
      if (pendingDelete.kind === "category") {
        await categoriesApi.deleteCategory(pendingDelete.id);
      } else {
        await categoriesApi.deleteRule(pendingDelete.id);
      }
      setPendingDelete(null);
      await loadData();
    } catch (err: unknown) {
      setPendingDelete(null);
      if (err instanceof ApiClientError) {
        setDeleteError(err.message);
      } else {
        setDeleteError("Unable to delete the selected item.");
      }
    } finally {
      setIsDeleting(false);
    }
  }

  if (isLoading) {
    return (
      <section className="surface">
        <p className="text-secondary" role="status" aria-live="polite">
          Loading categories and categorization rules…
        </p>
      </section>
    );
  }

  if (loadError) {
    return (
      <section className="surface">
        <div className="banner banner-error" role="alert">
          <p>{loadError}</p>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            style={{ marginTop: "var(--space-3)" }}
            onClick={() => void loadData()}
          >
            Retry
          </button>
        </div>
      </section>
    );
  }

  return (
    <div className="section-stack">
      {deleteError && (
        <div className="banner banner-error" role="alert">
          {deleteError}
        </div>
      )}

      {/* Categories Section */}
      <section className="surface" aria-labelledby="categories-heading">
        <div className="section-header-row">
          <div>
            <h2 id="categories-heading">Categories</h2>
            <p className="page-subtitle">
              Classify expense categories as Essential or Luxury for spending
              ratio and forecast simulations.
            </p>
          </div>
        </div>

        {catSuccess && (
          <div
            className="banner banner-success"
            role="status"
            style={{ marginBottom: "var(--space-4)" }}
          >
            {catSuccess}
          </div>
        )}

        {catError && (
          <div
            className="banner banner-error"
            role="alert"
            style={{ marginBottom: "var(--space-4)" }}
          >
            {catError}
          </div>
        )}

        <form
          onSubmit={handleCreateCategory}
          noValidate
          style={{ marginBottom: "var(--space-6)" }}
        >
          <div className="form-grid">
            <div className="field">
              <label htmlFor="category-name" className="field-label">
                Category name
              </label>
              <input
                id="category-name"
                type="text"
                className="field-input"
                value={catName}
                onChange={(e) => setCatName(e.target.value)}
                disabled={isCreatingCat}
                aria-invalid={Boolean(catFieldErrors.name)}
                aria-describedby={
                  catFieldErrors.name ? "category-name-error" : undefined
                }
                placeholder="e.g., Healthcare or Subscriptions"
                required
              />
              {catFieldErrors.name && (
                <span id="category-name-error" className="field-error">
                  {catFieldErrors.name}
                </span>
              )}
            </div>

            <div className="field">
              <label htmlFor="category-kind" className="field-label">
                Kind
              </label>
              <select
                id="category-kind"
                className="field-select"
                value={catKind}
                onChange={(e) => setCatKind(e.target.value as CategoryKind)}
                disabled={isCreatingCat}
              >
                <option value="EXPENSE">Expense</option>
                <option value="INCOME">Income</option>
              </select>
            </div>

            {catKind === "EXPENSE" && (
              <div className="field">
                <label
                  htmlFor="category-spending-class"
                  className="field-label"
                >
                  Spending classification
                </label>
                <select
                  id="category-spending-class"
                  className="field-select"
                  value={spendingClass}
                  onChange={(e) =>
                    setSpendingClass(e.target.value as SpendingClass)
                  }
                  disabled={isCreatingCat}
                >
                  <option value="ESSENTIAL">
                    Essential (needs &amp; fixed obligations)
                  </option>
                  <option value="LUXURY">
                    Luxury (discretionary spending)
                  </option>
                </select>
              </div>
            )}

            <div>
              <button
                type="submit"
                className="btn btn-primary"
                disabled={isCreatingCat}
              >
                {isCreatingCat ? "Adding…" : "Add category"}
              </button>
            </div>
          </div>
        </form>

        {categories.length === 0 ? (
          <div className="empty-state">
            <div className="empty-state-title">No categories configured</div>
            <p className="empty-state-body">
              Add at least one Income or Expense category above to organize your
              ledger and budgets.
            </p>
          </div>
        ) : (
          <div className="table-scroll">
            <table className="ledger-table responsive-table">
              <thead>
                <tr>
                  <th scope="col">Category</th>
                  <th scope="col">Kind</th>
                  <th scope="col">Spending Class</th>
                  <th scope="col" className="col-num">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody>
                {categories.map((category) => (
                  <tr key={category.id}>
                    <td data-label="Category">
                      <strong>{category.name}</strong>
                    </td>
                    <td data-label="Kind">
                      <span
                        className={
                          category.kind === "INCOME"
                            ? "badge badge-income"
                            : "badge badge-expense"
                        }
                      >
                        {category.kind === "INCOME" ? "Income" : "Expense"}
                      </span>
                    </td>
                    <td data-label="Spending Class">
                      {category.spending_class === "ESSENTIAL" && (
                        <span className="badge badge-essential">Essential</span>
                      )}
                      {category.spending_class === "LUXURY" && (
                        <span className="badge badge-luxury">Luxury</span>
                      )}
                      {category.spending_class === null && (
                        <span className="text-muted">Not applicable</span>
                      )}
                    </td>
                    <td data-label="Actions" className="col-num">
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => {
                          setDeleteError(null);
                          setPendingDelete({
                            kind: "category",
                            id: category.id,
                            label: category.name,
                          });
                        }}
                      >
                        Delete
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Auto-Categorization Rules Section */}
      <section className="surface" aria-labelledby="rules-heading">
        <div className="section-header-row">
          <div>
            <h2 id="rules-heading">Auto-Categorization Rules</h2>
            <p className="page-subtitle">
              Automatically assign a category when a merchant name contains a
              keyword (case-insensitive). Lower priority numbers match first.
            </p>
          </div>
        </div>

        {ruleSuccess && (
          <div
            className="banner banner-success"
            role="status"
            style={{ marginBottom: "var(--space-4)" }}
          >
            {ruleSuccess}
          </div>
        )}

        {ruleError && (
          <div
            className="banner banner-error"
            role="alert"
            style={{ marginBottom: "var(--space-4)" }}
          >
            {ruleError}
          </div>
        )}

        <form
          onSubmit={handleCreateRule}
          noValidate
          style={{ marginBottom: "var(--space-6)" }}
        >
          <div className="form-grid">
            <div className="field">
              <label htmlFor="rule-keyword" className="field-label">
                Merchant keyword
              </label>
              <input
                id="rule-keyword"
                type="text"
                className="field-input"
                value={matchKeyword}
                onChange={(e) => setMatchKeyword(e.target.value)}
                disabled={isCreatingRule || categories.length === 0}
                aria-invalid={Boolean(ruleFieldErrors.matchKeyword)}
                aria-describedby={
                  ruleFieldErrors.matchKeyword
                    ? "rule-keyword-error"
                    : undefined
                }
                placeholder="e.g., GRAB or MERALCO"
                required
              />
              {ruleFieldErrors.matchKeyword && (
                <span id="rule-keyword-error" className="field-error">
                  {ruleFieldErrors.matchKeyword}
                </span>
              )}
            </div>

            <div className="field">
              <label htmlFor="rule-category" className="field-label">
                Assign category
              </label>
              <select
                id="rule-category"
                className="field-select"
                value={ruleCategoryId}
                onChange={(e) => setRuleCategoryId(e.target.value)}
                disabled={isCreatingRule || categories.length === 0}
                aria-invalid={Boolean(ruleFieldErrors.categoryId)}
              >
                {categories.length === 0 ? (
                  <option value="">Create a category first</option>
                ) : (
                  categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.kind === "INCOME" ? "Income" : "Expense"})
                    </option>
                  ))
                )}
              </select>
              {ruleFieldErrors.categoryId && (
                <span className="field-error">
                  {ruleFieldErrors.categoryId}
                </span>
              )}
            </div>

            <div className="field">
              <label htmlFor="rule-priority" className="field-label">
                Priority (1 – 10,000)
              </label>
              <input
                id="rule-priority"
                type="text"
                inputMode="numeric"
                className="field-input tabular-nums"
                value={priorityInput}
                onChange={(e) => setPriorityInput(e.target.value)}
                disabled={isCreatingRule || categories.length === 0}
                aria-invalid={Boolean(ruleFieldErrors.priority)}
                aria-describedby="rule-priority-hint rule-priority-error"
              />
              <span id="rule-priority-hint" className="field-hint">
                Lower numbers evaluate first.
              </span>
              {ruleFieldErrors.priority && (
                <span id="rule-priority-error" className="field-error">
                  {ruleFieldErrors.priority}
                </span>
              )}
            </div>

            <div>
              <button
                type="submit"
                className="btn btn-primary"
                disabled={isCreatingRule || categories.length === 0}
              >
                {isCreatingRule ? "Saving rule…" : "Add rule"}
              </button>
            </div>
          </div>
        </form>

        {rules.length === 0 ? (
          <div className="empty-state">
            <div className="empty-state-title">
              No auto-categorization rules yet
            </div>
            <p className="empty-state-body">
              Add a keyword rule above so recurring merchants and bank CSV rows
              categorize automatically.
            </p>
          </div>
        ) : (
          <div className="table-scroll">
            <table className="ledger-table responsive-table">
              <thead>
                <tr>
                  <th scope="col" className="col-num">
                    Priority
                  </th>
                  <th scope="col">Match Keyword</th>
                  <th scope="col">Assigned Category</th>
                  <th scope="col" className="col-num">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody>
                {rules.map((rule) => (
                  <tr key={rule.id}>
                    <td
                      data-label="Priority"
                      className="col-num text-secondary"
                    >
                      {rule.priority}
                    </td>
                    <td data-label="Match Keyword">
                      <code className="text-mono">{rule.match_keyword}</code>
                    </td>
                    <td data-label="Assigned Category">{rule.category_name}</td>
                    <td data-label="Actions" className="col-num">
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => {
                          setDeleteError(null);
                          setPendingDelete({
                            kind: "rule",
                            id: rule.id,
                            label: `${rule.match_keyword} → ${rule.category_name}`,
                          });
                        }}
                      >
                        Delete
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <ConfirmDialog
        open={pendingDelete !== null}
        title={
          pendingDelete?.kind === "category"
            ? "Delete category?"
            : "Delete categorization rule?"
        }
        description={
          pendingDelete?.kind === "category"
            ? `Are you sure you want to delete "${pendingDelete.label}"? Categories referenced by existing transactions, budgets, or rules cannot be deleted until those references are removed.`
            : `Are you sure you want to remove the rule "${pendingDelete?.label ?? ""}"? Existing transactions will keep their current categories.`
        }
        confirmLabel="Delete"
        isDestructive
        isBusy={isDeleting}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setPendingDelete(null)}
      />
    </div>
  );
}
