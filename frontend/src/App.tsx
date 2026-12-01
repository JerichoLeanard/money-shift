import { useEffect, useState } from "react";

interface HealthResponse {
  status: string;
  service: string;
  database: string;
  timestamp?: string;
}

export function App() {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/v1/health")
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return (await res.json()) as HealthResponse;
      })
      .then(setHealth)
      .catch((err: Error) => setError(err.message));
  }, []);

  return (
    <main className="shell">
      <header className="header">
        <img src="/icons/icon.svg" alt="Money Shift logo" className="logo" />
        <div>
          <h1 style={{ margin: 0, fontSize: "1.5rem" }}>Money Shift</h1>
          <p style={{ margin: 0, color: "#475569", fontSize: "0.9rem" }}>
            Predictive Finance &amp; Cashflow Forecaster
          </p>
        </div>
      </header>

      <section className="panel" aria-label="System Connectivity Status">
        <h2 style={{ marginTop: 0, fontSize: "1.1rem" }}>Container Stack Diagnostics</h2>

        {error && (
          <p className="badge-err">Backend unreachable via Vite proxy: {error}</p>
        )}

        {!health && !error && <p>Checking backend and PostgreSQL connectivity...</p>}

        {health && (
          <div>
            <div className="status-row">
              <span>API Service</span>
              <span className="badge-ok">{health.service} ({health.status})</span>
            </div>
            <div className="status-row">
              <span>PostgreSQL Database</span>
              <span className="badge-ok">{health.database}</span>
            </div>
            <div className="status-row">
              <span>Server Timestamp (UTC)</span>
              <span>{health.timestamp ?? "N/A"}</span>
            </div>
          </div>
        )}
      </section>
    </main>
  );
}
