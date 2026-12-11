import { useCallback, useEffect, useState, type FormEvent } from "react";
import { ApiClientError } from "../api/client";
import {
  forecastApi,
  type ConfidenceLevel,
  type ForecastHorizon,
  type ForecastResponse,
  type SimulateForecastResponse,
  type SimulatePurchaseInput,
} from "../api/forecast.api";
import { ForecastChart } from "../components/ForecastChart";
import { useAuth } from "../context/AuthContext";
import {
  formatMinorToCurrency,
  parseMajorToMinor,
  subtractMinorUnits,
} from "../utils/money";

const HORIZONS: ForecastHorizon[] = [3, 6, 12];

function formatConfidenceBadge(level: ConfidenceLevel): {
  label: string;
  className: string;
} {
  switch (level) {
    case "HIGH":
      return {
        label: "High Confidence",
        className: "badge badge-essential",
      };
    case "MEDIUM":
      return {
        label: "Medium Confidence",
        className: "badge badge-warning",
      };
    case "LOW":
      return { label: "Low Confidence", className: "badge" };
  }
}

export function ForecastPage() {
  const { user } = useAuth();
  const currencyCode = user?.currency_code ?? "PHP";

  const [months, setMonths] = useState<ForecastHorizon>(6);
  const [baseline, setBaseline] = useState<ForecastResponse | null>(null);
  const [simulation, setSimulation] = useState<SimulateForecastResponse | null>(
    null,
  );
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Progressive disclosure for What-If Simulator
  const [simulatorOpen, setSimulatorOpen] = useState(false);

  // What-If simulator controls
  const [luxuryReductionInput, setLuxuryReductionInput] = useState("20");
  const [plannedPurchases, setPlannedPurchases] = useState<
    SimulatePurchaseInput[]
  >([]);
  const [purchaseMonthOffset, setPurchaseMonthOffset] = useState("1");
  const [purchaseLabel, setPurchaseLabel] = useState("");
  const [purchaseAmountInput, setPurchaseAmountInput] = useState("");
  const [purchaseError, setPurchaseError] = useState<string | null>(null);

  const [simError, setSimError] = useState<string | null>(null);
  const [isSimulating, setIsSimulating] = useState(false);

  const loadBaseline = useCallback(async (targetMonths: ForecastHorizon) => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const res = await forecastApi.getBaseline(targetMonths);
      setBaseline(res);
    } catch (err: unknown) {
      setLoadError(
        err instanceof ApiClientError
          ? err.message
          : "Unable to load cashflow forecast right now.",
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadBaseline(months);
  }, [months, loadBaseline]);

  function handleHorizonChange(nextMonths: ForecastHorizon) {
    setMonths(nextMonths);
    setSimulation(null);
    setSimError(null);
    setPlannedPurchases((prev) =>
      prev.filter((item) => item.monthOffset <= nextMonths),
    );
    setPurchaseMonthOffset((prev) => (Number(prev) > nextMonths ? "1" : prev));
  }

  function handleAddPurchase() {
    setPurchaseError(null);

    const trimmedLabel = purchaseLabel.trim();
    if (!trimmedLabel) {
      setPurchaseError("Enter a description for the planned purchase.");
      return;
    }

    const offsetNum = Number(purchaseMonthOffset);
    if (!Number.isInteger(offsetNum) || offsetNum < 1 || offsetNum > months) {
      setPurchaseError(`Select a month offset between 1 and ${months}.`);
      return;
    }

    const parsed = parseMajorToMinor(purchaseAmountInput, {
      allowNegative: false,
      allowZero: false,
    });
    if (!parsed.ok) {
      setPurchaseError(parsed.error);
      return;
    }

    setPlannedPurchases((prev) => [
      ...prev,
      {
        monthOffset: offsetNum,
        amountMinor: parsed.minor,
        label: trimmedLabel,
      },
    ]);
    setPurchaseLabel("");
    setPurchaseAmountInput("");
  }

  function handleRemovePurchase(indexToRemove: number) {
    setPlannedPurchases((prev) =>
      prev.filter((_, idx) => idx !== indexToRemove),
    );
  }

  function handleResetSimulation() {
    setSimulation(null);
    setSimError(null);
    setLuxuryReductionInput("20");
    setPlannedPurchases([]);
    setPurchaseLabel("");
    setPurchaseAmountInput("");
    setPurchaseError(null);
  }

  async function handleRunSimulation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSimError(null);

    const trimmed = luxuryReductionInput.trim();
    const reductionPct = /^\d+$/.test(trimmed) ? Number(trimmed) : NaN;
    if (
      !Number.isInteger(reductionPct) ||
      reductionPct < 0 ||
      reductionPct > 100
    ) {
      setSimError(
        "Luxury spending reduction must be a whole percentage between 0 and 100.",
      );
      return;
    }

    setIsSimulating(true);
    try {
      const res = await forecastApi.simulate({
        months,
        luxuryReductionPct: reductionPct,
        oneTimePurchases: plannedPurchases,
      });
      setSimulation(res);
      setBaseline(res.baseline);
    } catch (err: unknown) {
      setSimError(
        err instanceof ApiClientError
          ? err.message
          : "Unable to run What-If simulation right now.",
      );
    } finally {
      setIsSimulating(false);
    }
  }

  const activeForecast = simulation ? simulation.simulated : baseline;

  return (
    <div>
      <header className="page-header">
        <div>
          <h1>Forecast</h1>
          <p className="page-subtitle">
            Deterministic cashflow runway and non-destructive What-If scenario
            modeling.
          </p>
        </div>

        <div className="inline-actions">
          <div
            className="segmented-toggle"
            role="group"
            aria-label="Forecast horizon"
          >
            {HORIZONS.map((h) => (
              <button
                key={h}
                type="button"
                className="segmented-btn"
                aria-pressed={months === h}
                onClick={() => handleHorizonChange(h)}
              >
                {h}M
              </button>
            ))}
          </div>

          <button
            type="button"
            className={simulatorOpen ? "btn btn-secondary" : "btn btn-accent"}
            aria-expanded={simulatorOpen}
            onClick={() => setSimulatorOpen((prev) => !prev)}
          >
            {simulatorOpen ? "Hide What-If" : "What-If Simulator"}
          </button>
        </div>
      </header>

      {isLoading && (
        <section className="surface">
          <p className="text-secondary" role="status" aria-live="polite">
            Calculating {months}-month deterministic forecast…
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
              onClick={() => void loadBaseline(months)}
            >
              Retry
            </button>
          </div>
        </section>
      )}

      {!isLoading && !loadError && baseline && activeForecast && (
        <div className="section-stack">
          {baseline.warning && (
            <div className="banner banner-warning" role="status">
              <strong>Confidence Note:</strong> {baseline.warning}
            </div>
          )}

          {simulation && (
            <div className="banner banner-info" role="status">
              <div
                className="inline-actions"
                style={{ justifyContent: "space-between" }}
              >
                <span>
                  <strong>What-If Active:</strong> {luxuryReductionInput}%
                  luxury reduction
                  {plannedPurchases.length > 0
                    ? ` + ${plannedPurchases.length} planned item(s)`
                    : ""}
                  . Ledger records remain untouched.
                </span>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={handleResetSimulation}
                >
                  Reset
                </button>
              </div>
            </div>
          )}

          {/* Collapsible What-If Simulator */}
          {simulatorOpen && (
            <section className="surface" aria-labelledby="simulator-heading">
              <div className="section-header-row">
                <div>
                  <h2 id="simulator-heading">What-If Cashflow Simulator</h2>
                  <p className="page-subtitle">
                    Test trimming luxury spending or adding planned one-time
                    purchases.
                  </p>
                </div>
                {simulation && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={handleResetSimulation}
                  >
                    Reset simulation
                  </button>
                )}
              </div>

              {simError && (
                <div
                  className="banner banner-error"
                  role="alert"
                  style={{ marginBottom: "var(--space-4)" }}
                >
                  {simError}
                </div>
              )}

              <form onSubmit={handleRunSimulation} noValidate>
                <div className="form-grid">
                  <div className="field">
                    <label htmlFor="sim-luxury-pct" className="field-label">
                      Luxury spending reduction (%)
                    </label>
                    <input
                      id="sim-luxury-pct"
                      type="text"
                      inputMode="numeric"
                      className="field-input tabular-nums"
                      value={luxuryReductionInput}
                      onChange={(e) => setLuxuryReductionInput(e.target.value)}
                      disabled={isSimulating}
                    />
                    <span className="field-hint">
                      0% keeps baseline; 100% eliminates variable luxury spend.
                    </span>
                  </div>
                </div>

                <div
                  className="surface-subtle"
                  style={{ marginTop: "var(--space-4)" }}
                >
                  <div
                    className="field-label"
                    style={{ marginBottom: "var(--space-2)" }}
                  >
                    Planned One-Time Purchases (Optional)
                  </div>

                  {purchaseError && (
                    <div
                      className="banner banner-error"
                      role="alert"
                      style={{ marginBottom: "var(--space-3)" }}
                    >
                      {purchaseError}
                    </div>
                  )}

                  <div className="form-grid">
                    <div className="field">
                      <label htmlFor="purchase-month" className="field-label">
                        Target month
                      </label>
                      <select
                        id="purchase-month"
                        className="field-select tabular-nums"
                        value={purchaseMonthOffset}
                        onChange={(e) => setPurchaseMonthOffset(e.target.value)}
                        disabled={isSimulating}
                      >
                        {baseline.projections.map((p) => (
                          <option
                            key={p.monthOffset}
                            value={String(p.monthOffset)}
                          >
                            M+{p.monthOffset} ({p.monthKey})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="field">
                      <label htmlFor="purchase-label" className="field-label">
                        Description
                      </label>
                      <input
                        id="purchase-label"
                        type="text"
                        className="field-input"
                        value={purchaseLabel}
                        onChange={(e) => setPurchaseLabel(e.target.value)}
                        disabled={isSimulating}
                        placeholder="e.g., Laptop upgrade"
                      />
                    </div>

                    <div className="field">
                      <label htmlFor="purchase-amount" className="field-label">
                        Cost ({currencyCode})
                      </label>
                      <input
                        id="purchase-amount"
                        type="text"
                        inputMode="decimal"
                        className="field-input tabular-nums"
                        value={purchaseAmountInput}
                        onChange={(e) => setPurchaseAmountInput(e.target.value)}
                        disabled={isSimulating}
                        placeholder="0.00"
                      />
                    </div>

                    <div>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        disabled={isSimulating}
                        onClick={handleAddPurchase}
                      >
                        + Add item
                      </button>
                    </div>
                  </div>

                  {plannedPurchases.length > 0 && (
                    <div
                      className="card-list"
                      style={{ marginTop: "var(--space-3)" }}
                    >
                      {plannedPurchases.map((item, idx) => {
                        const targetMonthKey =
                          baseline.projections[item.monthOffset - 1]
                            ?.monthKey ?? `M+${item.monthOffset}`;
                        return (
                          <div
                            key={`${item.label}-${item.monthOffset}-${idx}`}
                            className="budget-flag-item"
                          >
                            <div>
                              <strong>{item.label}</strong>
                              <div className="cell-sub tabular-nums">
                                M+{item.monthOffset} ({targetMonthKey})
                              </div>
                            </div>
                            <div className="inline-actions">
                              <strong className="money-nowrap money-negative">
                                {formatMinorToCurrency(
                                  -item.amountMinor,
                                  currencyCode,
                                )}
                              </strong>
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                disabled={isSimulating}
                                onClick={() => handleRemovePurchase(idx)}
                              >
                                Remove
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div
                  className="inline-actions"
                  style={{ marginTop: "var(--space-4)" }}
                >
                  <button
                    type="submit"
                    className="btn btn-primary"
                    disabled={isSimulating}
                  >
                    {isSimulating
                      ? "Running simulation…"
                      : "Run What-If simulation"}
                  </button>
                </div>
              </form>
            </section>
          )}

          {/* 1. Runway Summary Strip (2x2 on mobile) */}
          <section
            className="surface"
            aria-labelledby="forecast-summary-heading"
          >
            <div className="section-header-row">
              <div>
                <h2 id="forecast-summary-heading">
                  {months}-Month Runway Summary
                </h2>
                <p className="page-subtitle">Starting {baseline.startMonth}</p>
              </div>
              <span
                className={
                  formatConfidenceBadge(baseline.confidenceLevel).className
                }
              >
                {formatConfidenceBadge(baseline.confidenceLevel).label}
              </span>
            </div>

            <div className="metric-strip">
              <div className="metric-cell">
                <div className="metric-cell-label">Starting Liquid</div>
                <div className="metric-cell-value money-nowrap">
                  {formatMinorToCurrency(
                    baseline.startingLiquidBalanceMinor,
                    currencyCode,
                  )}
                </div>
                <div className="metric-cell-note">Actual today</div>
              </div>

              <div className="metric-cell">
                <div className="metric-cell-label">Baseline Low</div>
                <div
                  className={
                    baseline.summary.lowestProjectedBalanceMinor < 0
                      ? "metric-cell-value money-nowrap money-negative"
                      : "metric-cell-value money-nowrap"
                  }
                >
                  {formatMinorToCurrency(
                    baseline.summary.lowestProjectedBalanceMinor,
                    currencyCode,
                  )}
                </div>
                <div className="metric-cell-note tabular-nums">
                  In {baseline.summary.lowestBalanceMonth}
                </div>
              </div>

              {simulation ? (
                <div className="metric-cell">
                  <div className="metric-cell-label">What-If Low</div>
                  <div
                    className={
                      simulation.simulated.summary.lowestProjectedBalanceMinor <
                      0
                        ? "metric-cell-value money-nowrap money-negative"
                        : "metric-cell-value money-nowrap money-positive"
                    }
                  >
                    {formatMinorToCurrency(
                      simulation.simulated.summary.lowestProjectedBalanceMinor,
                      currencyCode,
                    )}
                  </div>
                  <div className="metric-cell-note tabular-nums">
                    {(() => {
                      const diff = subtractMinorUnits(
                        simulation.simulated.summary
                          .lowestProjectedBalanceMinor,
                        baseline.summary.lowestProjectedBalanceMinor,
                      );
                      return `${formatMinorToCurrency(diff, currencyCode, {
                        showPlusSign: true,
                      })} vs base`;
                    })()}
                  </div>
                </div>
              ) : (
                <div className="metric-cell">
                  <div className="metric-cell-label">
                    Ending (
                    {
                      baseline.projections[baseline.projections.length - 1]
                        ?.monthKey
                    }
                    )
                  </div>
                  <div
                    className={
                      (baseline.projections[baseline.projections.length - 1]
                        ?.endingBalanceMinor ?? 0) < 0
                        ? "metric-cell-value money-nowrap money-negative"
                        : "metric-cell-value money-nowrap money-positive"
                    }
                  >
                    {formatMinorToCurrency(
                      baseline.projections[baseline.projections.length - 1]
                        ?.endingBalanceMinor ?? 0,
                      currencyCode,
                    )}
                  </div>
                  <div className="metric-cell-note">End of {months}M</div>
                </div>
              )}

              <div className="metric-cell">
                <div className="metric-cell-label">Runway Status</div>
                <div
                  className={
                    activeForecast.summary.hasNegativeRunway
                      ? "metric-cell-value money-negative"
                      : "metric-cell-value money-positive"
                  }
                >
                  {activeForecast.summary.hasNegativeRunway
                    ? `Deficit ${activeForecast.summary.firstDeficitMonth}`
                    : "Positive"}
                </div>
                <div className="metric-cell-note">
                  {simulation ? "Simulated" : "Baseline"}
                </div>
              </div>
            </div>
          </section>

          {/* 2. Trajectory Visualization */}
          <section
            className="surface"
            aria-labelledby="trajectory-chart-heading"
          >
            <h2 id="trajectory-chart-heading">
              Projected Ending Liquid Balance
            </h2>
            <p
              className="page-subtitle"
              style={{ marginBottom: "var(--space-3)" }}
            >
              Tap or click any month marker to inspect exact figures.
            </p>
            <ForecastChart
              baselineProjections={baseline.projections}
              simulatedProjections={simulation?.simulated.projections ?? null}
              currencyCode={currencyCode}
            />
          </section>

          {/* 3. Month-by-Month Schedule (Desktop Table + Clean Mobile Cards) */}
          <section
            className="surface surface-mobile-flat"
            aria-labelledby="projection-table-heading"
          >
            <div className="section-header-row">
              <div>
                <h2 id="projection-table-heading">
                  Month-by-Month Schedule (
                  {simulation ? "Simulated What-If" : "Projected Baseline"})
                </h2>
                <p className="page-subtitle">
                  Deterministic projections in {currencyCode}.
                </p>
              </div>
            </div>

            {/* Desktop Table */}
            <div className="desktop-only">
              <table className="ledger-table">
                <thead>
                  <tr>
                    <th scope="col">Month</th>
                    <th scope="col" className="col-num">
                      Inflows
                    </th>
                    <th scope="col" className="col-num">
                      Recurring Out
                    </th>
                    <th scope="col" className="col-num">
                      Variable Out
                    </th>
                    {simulation && (
                      <th scope="col" className="col-num">
                        One-Time Sim.
                      </th>
                    )}
                    <th scope="col" className="col-num">
                      Net Change
                    </th>
                    <th scope="col" className="col-num">
                      Ending ({currencyCode})
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {activeForecast.projections.map((row) => (
                    <tr key={row.monthKey}>
                      <td className="tabular-nums">
                        <div className="cell-primary">{row.monthKey}</div>
                        <div className="cell-sub">
                          Start{" "}
                          {formatMinorToCurrency(
                            row.startingBalanceMinor,
                            currencyCode,
                          )}
                        </div>
                      </td>
                      <td className="col-num money-nowrap money-positive">
                        {formatMinorToCurrency(
                          row.recurringIncomeMinor,
                          currencyCode,
                          { showPlusSign: true },
                        )}
                      </td>
                      <td className="col-num money-nowrap money-negative">
                        {formatMinorToCurrency(
                          -row.recurringExpenseMinor,
                          currencyCode,
                        )}
                      </td>
                      <td className="col-num">
                        <div className="money-nowrap money-negative">
                          {formatMinorToCurrency(
                            -(
                              row.variableEssentialMinor +
                              row.variableLuxuryMinor
                            ),
                            currencyCode,
                          )}
                        </div>
                        <div className="cell-sub tabular-nums">
                          Ess{" "}
                          {formatMinorToCurrency(
                            row.variableEssentialMinor,
                            currencyCode,
                          )}{" "}
                          · Lux{" "}
                          {formatMinorToCurrency(
                            row.variableLuxuryMinor,
                            currencyCode,
                          )}
                        </div>
                      </td>
                      {simulation && (
                        <td className="col-num money-nowrap money-negative">
                          {row.simulatedPurchaseMinor > 0
                            ? formatMinorToCurrency(
                                -row.simulatedPurchaseMinor,
                                currencyCode,
                              )
                            : "—"}
                        </td>
                      )}
                      <td
                        className={
                          row.netChangeMinor < 0
                            ? "col-num money-nowrap money-negative"
                            : "col-num money-nowrap money-positive"
                        }
                      >
                        {formatMinorToCurrency(
                          row.netChangeMinor,
                          currencyCode,
                          { showPlusSign: true },
                        )}
                      </td>
                      <td
                        className={
                          row.endingBalanceMinor < 0
                            ? "col-num money-nowrap money-negative"
                            : "col-num money-nowrap"
                        }
                      >
                        <strong>
                          {formatMinorToCurrency(
                            row.endingBalanceMinor,
                            currencyCode,
                          )}
                        </strong>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Dedicated Mobile Schedule Cards */}
            <div className="mobile-only card-list">
              {activeForecast.projections.map((row) => (
                <article key={row.monthKey} className="data-card">
                  <div className="data-card-top">
                    <div>
                      <div className="data-card-title tabular-nums">
                        {row.monthKey}
                      </div>
                      <div className="cell-sub tabular-nums">
                        Start{" "}
                        {formatMinorToCurrency(
                          row.startingBalanceMinor,
                          currencyCode,
                        )}
                      </div>
                    </div>
                    <div style={{ textAlign: "right" }}>
                      <div
                        className={
                          row.endingBalanceMinor < 0
                            ? "data-card-amount money-negative"
                            : "data-card-amount"
                        }
                      >
                        {formatMinorToCurrency(
                          row.endingBalanceMinor,
                          currencyCode,
                        )}
                      </div>
                      <div
                        className={
                          row.netChangeMinor < 0
                            ? "cell-sub money-nowrap money-negative"
                            : "cell-sub money-nowrap money-positive"
                        }
                      >
                        Net{" "}
                        {formatMinorToCurrency(
                          row.netChangeMinor,
                          currencyCode,
                          { showPlusSign: true },
                        )}
                      </div>
                    </div>
                  </div>

                  <div
                    className="kv-list"
                    style={{ marginTop: "var(--space-1)" }}
                  >
                    <div className="kv-row" style={{ padding: "4px 0" }}>
                      <span className="kv-label">Inflows</span>
                      <span className="kv-value money-nowrap money-positive">
                        {formatMinorToCurrency(
                          row.recurringIncomeMinor,
                          currencyCode,
                          { showPlusSign: true },
                        )}
                      </span>
                    </div>
                    <div className="kv-row" style={{ padding: "4px 0" }}>
                      <span className="kv-label">Recurring Out</span>
                      <span className="kv-value money-nowrap money-negative">
                        {formatMinorToCurrency(
                          -row.recurringExpenseMinor,
                          currencyCode,
                        )}
                      </span>
                    </div>
                    <div className="kv-row" style={{ padding: "4px 0" }}>
                      <span className="kv-label">Variable Out</span>
                      <div style={{ textAlign: "right" }}>
                        <div className="kv-value money-nowrap money-negative">
                          {formatMinorToCurrency(
                            -(
                              row.variableEssentialMinor +
                              row.variableLuxuryMinor
                            ),
                            currencyCode,
                          )}
                        </div>
                        <div className="cell-sub tabular-nums">
                          Ess{" "}
                          {formatMinorToCurrency(
                            row.variableEssentialMinor,
                            currencyCode,
                          )}{" "}
                          · Lux{" "}
                          {formatMinorToCurrency(
                            row.variableLuxuryMinor,
                            currencyCode,
                          )}
                        </div>
                      </div>
                    </div>
                    {simulation && row.simulatedPurchaseMinor > 0 && (
                      <div className="kv-row" style={{ padding: "4px 0" }}>
                        <span className="kv-label">One-Time Sim.</span>
                        <span className="kv-value money-nowrap money-negative">
                          {formatMinorToCurrency(
                            -row.simulatedPurchaseMinor,
                            currencyCode,
                          )}
                        </span>
                      </div>
                    )}
                  </div>
                </article>
              ))}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
