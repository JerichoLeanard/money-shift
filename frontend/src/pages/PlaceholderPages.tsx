import { useAuth } from "../context/AuthContext";

interface SectionPlaceholderProps {
  title: string;
  subtitle: string;
  phaseStep: string;
  scopeDescription: string;
}

function SectionPlaceholder({
  title,
  subtitle,
  phaseStep,
  scopeDescription,
}: SectionPlaceholderProps) {
  const { user } = useAuth();

  return (
    <div>
      <header className="page-header">
        <div>
          <h1>{title}</h1>
          <p className="page-subtitle">{subtitle}</p>
        </div>
      </header>

      <section className="surface" aria-label={`${title} module status`}>
        <h2>{phaseStep}</h2>
        <p className="text-secondary" style={{ marginTop: "var(--space-2)" }}>
          {scopeDescription}
        </p>

        <div className="detail-list">
          <div className="detail-item">
            <div className="detail-label">Authenticated Ledger</div>
            <div className="detail-value">{user?.email}</div>
          </div>
          <div className="detail-item">
            <div className="detail-label">Reporting Currency</div>
            <div className="detail-value text-mono">{user?.currency_code ?? "PHP"}</div>
          </div>
          <div className="detail-item">
            <div className="detail-label">Data Integrity Policy</div>
            <div className="detail-value">Live API only (no fabricated values)</div>
          </div>
        </div>
      </section>
    </div>
  );
}

export function OverviewPage() {
  return (
    <SectionPlaceholder
      title="Overview"
      subtitle="Consolidated cash position, recent ledger activity, and upcoming obligations."
      phaseStep="Scheduled for Steps 6.2 – 6.4"
      scopeDescription="Once Accounts, Transactions, Budgets, and Forecast endpoints are wired, this screen will summarize verified liquid balances and cashflow projections."
    />
  );
}

export function AccountsPage() {
  return (
    <SectionPlaceholder
      title="Accounts"
      subtitle="Manage cash, checking, savings, and credit accounts with exact minor-unit balances."
      phaseStep="Scheduled for Step 6.2"
      scopeDescription="Will connect to GET /accounts, POST /accounts, and PATCH /accounts/:id with computed liquidBalanceMinor values."
    />
  );
}

export function TransactionsPage() {
  return (
    <SectionPlaceholder
      title="Transactions"
      subtitle="Record income, expenses, account transfers, categorization rules, and CSV imports."
      phaseStep="Scheduled for Step 6.2"
      scopeDescription="Will connect to /transactions, /transactions/transfer, /categories, /categorization-rules, and /accounts/:id/import-csv."
    />
  );
}

export function RecurringPage() {
  return (
    <SectionPlaceholder
      title="Recurring"
      subtitle="Configure scheduled income and bills and materialize due entries into the ledger."
      phaseStep="Scheduled for Step 6.3"
      scopeDescription="Will connect to /recurring-rules and POST /recurring-rules/materialize."
    />
  );
}

export function BudgetsPage() {
  return (
    <SectionPlaceholder
      title="Budgets"
      subtitle="Set monthly spending caps per expense category and monitor utilization."
      phaseStep="Scheduled for Step 6.3"
      scopeDescription="Will connect to PUT /budgets and monthly spending comparisons."
    />
  );
}

export function AnalyticsPage() {
  return (
    <SectionPlaceholder
      title="Analytics"
      subtitle="Monthly income vs. expense breakdown and Essential vs. Luxury spending classification."
      phaseStep="Scheduled for Step 6.3"
      scopeDescription="Will connect to GET /analytics/monthly?month=YYYY-MM."
    />
  );
}

export function ForecastPage() {
  return (
    <SectionPlaceholder
      title="Forecast"
      subtitle="Deterministic 3, 6, and 12-month cashflow projections and non-destructive What-If simulations."
      phaseStep="Scheduled for Step 6.4"
      scopeDescription="Will connect to GET /forecast and POST /forecast/simulate."
    />
  );
}

export function AlertsPage() {
  return (
    <SectionPlaceholder
      title="Alerts"
      subtitle="Budget threshold warnings, negative balance projections, and unread notifications."
      phaseStep="Scheduled for Step 6.4"
      scopeDescription="Will connect to GET /alerts and PATCH /alerts/:id/read."
    />
  );
}
