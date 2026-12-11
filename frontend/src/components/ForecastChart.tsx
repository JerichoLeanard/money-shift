import { useEffect, useState } from "react";
import type { ForecastMonthPoint } from "../api/forecast.api";
import { formatMinorToCurrency, subtractMinorUnits } from "../utils/money";

interface ForecastChartProps {
  baselineProjections: ForecastMonthPoint[];
  simulatedProjections?: ForecastMonthPoint[] | null;
  currencyCode: string;
}

const SVG_WIDTH = 720;
const SVG_HEIGHT = 260;
const PAD_LEFT = 76;
const PAD_RIGHT = 24;
const PAD_TOP = 24;
const PAD_BOTTOM = 40;

function formatCompactAxisAmount(minor: number, currencyCode: string): string {
  const major = Math.round(minor / 100);
  const absMajor = Math.abs(major);
  const sign = major < 0 ? "-" : "";
  const prefix = currencyCode === "PHP" ? "₱" : `${currencyCode} `;

  if (absMajor >= 1_000_000) {
    return `${sign}${prefix}${(absMajor / 1_000_000).toFixed(1)}M`;
  }
  if (absMajor >= 1_000) {
    return `${sign}${prefix}${Math.round(absMajor / 1_000)}k`;
  }
  return `${sign}${prefix}${absMajor}`;
}

export function ForecastChart({
  baselineProjections,
  simulatedProjections = null,
  currencyCode,
}: ForecastChartProps) {
  const [selectedIndex, setSelectedIndex] = useState(0);

  useEffect(() => {
    setSelectedIndex(0);
  }, [baselineProjections.length]);

  if (baselineProjections.length === 0) {
    return null;
  }

  const safeIndex = Math.min(selectedIndex, baselineProjections.length - 1);
  const activeBase = baselineProjections[safeIndex];
  const activeSim = simulatedProjections?.[safeIndex] ?? null;

  const allValues: number[] = baselineProjections.map(
    (p) => p.endingBalanceMinor,
  );
  if (simulatedProjections) {
    for (const p of simulatedProjections) {
      allValues.push(p.endingBalanceMinor);
    }
  }

  let rawMin = Math.min(...allValues);
  let rawMax = Math.max(...allValues);

  if (rawMin === rawMax) {
    rawMin -= 10000;
    rawMax += 10000;
  } else {
    const span = rawMax - rawMin;
    const pad = Math.round(span * 0.12);
    rawMin -= pad;
    rawMax += pad;
  }

  const plotWidth = SVG_WIDTH - PAD_LEFT - PAD_RIGHT;
  const plotHeight = SVG_HEIGHT - PAD_TOP - PAD_BOTTOM;

  const getX = (index: number): number => {
    if (baselineProjections.length === 1) {
      return PAD_LEFT + plotWidth / 2;
    }
    return PAD_LEFT + (index / (baselineProjections.length - 1)) * plotWidth;
  };

  const getY = (minor: number): number => {
    const ratio = (minor - rawMin) / (rawMax - rawMin);
    return PAD_TOP + plotHeight - ratio * plotHeight;
  };

  const baselinePoints = baselineProjections
    .map((p, idx) => `${getX(idx)},${getY(p.endingBalanceMinor)}`)
    .join(" ");

  const simulatedPoints = simulatedProjections
    ? simulatedProjections
        .map((p, idx) => `${getX(idx)},${getY(p.endingBalanceMinor)}`)
        .join(" ")
    : null;

  const midMinor = Math.round((rawMin + rawMax) / 2);
  const yTicks = [rawMax, midMinor, rawMin];
  const zeroInRange = rawMin < 0 && rawMax > 0;
  const zeroY = zeroInRange ? getY(0) : null;

  const labelStep = baselineProjections.length > 6 ? 2 : 1;

  return (
    <div>
      {/* Accessible Readout Bar for Selected Month */}
      <div
        className="surface-subtle"
        style={{
          marginBottom: "var(--space-3)",
          display: "flex",
          flexWrap: "wrap",
          justifyContent: "space-between",
          alignItems: "center",
          gap: "var(--space-2)",
        }}
        aria-live="polite"
      >
        <div>
          <span className="field-label">Selected: </span>
          <strong className="tabular-nums">{activeBase.monthKey}</strong>
          <span className="field-hint"> (M+{activeBase.monthOffset})</span>
        </div>

        <div className="inline-actions" style={{ gap: "var(--space-4)" }}>
          <span>
            <span className="field-hint">Baseline: </span>
            <strong
              className={
                activeBase.endingBalanceMinor < 0
                  ? "money-nowrap money-negative"
                  : "money-nowrap"
              }
            >
              {formatMinorToCurrency(
                activeBase.endingBalanceMinor,
                currencyCode,
              )}
            </strong>
          </span>

          {activeSim && (
            <>
              <span>
                <span className="field-hint">What-If: </span>
                <strong
                  className={
                    activeSim.endingBalanceMinor < 0
                      ? "money-nowrap money-negative"
                      : "money-nowrap"
                  }
                >
                  {formatMinorToCurrency(
                    activeSim.endingBalanceMinor,
                    currencyCode,
                  )}
                </strong>
              </span>

              <span>
                <span className="field-hint">Delta: </span>
                {(() => {
                  const delta = subtractMinorUnits(
                    activeSim.endingBalanceMinor,
                    activeBase.endingBalanceMinor,
                  );
                  return (
                    <strong
                      className={
                        delta < 0n
                          ? "money-nowrap money-negative"
                          : delta > 0n
                            ? "money-nowrap money-positive"
                            : "money-nowrap"
                      }
                    >
                      {formatMinorToCurrency(delta, currencyCode, {
                        showPlusSign: true,
                      })}
                    </strong>
                  );
                })()}
              </span>
            </>
          )}
        </div>
      </div>

      <div className="chart-frame">
        <svg
          className="forecast-svg"
          viewBox={`0 0 ${SVG_WIDTH} ${SVG_HEIGHT}`}
          preserveAspectRatio="xMidYMid meet"
          role="img"
          aria-labelledby="forecast-chart-title forecast-chart-desc"
        >
          <title id="forecast-chart-title">
            Ending Liquid Balance Trajectory ({currencyCode})
          </title>
          <desc id="forecast-chart-desc">
            Line chart comparing projected baseline ending liquid balance across{" "}
            {baselineProjections.length} months
            {simulatedProjections
              ? " against the simulated What-If trajectory"
              : ""}
            .
          </desc>

          {/* Horizontal Grid Lines & Y-Axis Labels */}
          {yTicks.map((tickVal, i) => {
            const y = getY(tickVal);
            return (
              <g key={`tick-${i}`}>
                <line
                  x1={PAD_LEFT}
                  y1={y}
                  x2={SVG_WIDTH - PAD_RIGHT}
                  y2={y}
                  stroke="var(--border-hairline)"
                  strokeWidth="1"
                />
                <text
                  x={PAD_LEFT - 8}
                  y={y + 4}
                  textAnchor="end"
                  fontSize="12"
                  fill="var(--ink-secondary)"
                  style={{ fontVariantNumeric: "tabular-nums" }}
                >
                  {formatCompactAxisAmount(tickVal, currencyCode)}
                </text>
              </g>
            );
          })}

          {/* Zero Balance Threshold Reference Line */}
          {zeroY !== null && (
            <g>
              <line
                x1={PAD_LEFT}
                y1={zeroY}
                x2={SVG_WIDTH - PAD_RIGHT}
                y2={zeroY}
                stroke="var(--status-danger)"
                strokeWidth="1.5"
                strokeDasharray="4 4"
              />
              <text
                x={SVG_WIDTH - PAD_RIGHT}
                y={zeroY - 6}
                textAnchor="end"
                fontSize="11"
                fontWeight="600"
                fill="var(--status-danger)"
              >
                Zero balance
              </text>
            </g>
          )}

          {/* Selected Month Vertical Guide */}
          <line
            x1={getX(safeIndex)}
            y1={PAD_TOP}
            x2={getX(safeIndex)}
            y2={SVG_HEIGHT - PAD_BOTTOM}
            stroke="var(--border-strong)"
            strokeWidth="1"
            strokeDasharray="2 2"
          />

          {/* Baseline Polyline (Light Sea Green) */}
          <polyline
            fill="none"
            stroke="var(--light-sea-green)"
            strokeWidth="3"
            points={baselinePoints}
          />

          {/* Simulated Polyline (Amber Glow) */}
          {simulatedPoints && (
            <polyline
              fill="none"
              stroke="var(--amber-glow)"
              strokeWidth="3"
              strokeDasharray="6 4"
              points={simulatedPoints}
            />
          )}

          {/* X-Axis Labels & Interactive Month Nodes */}
          {baselineProjections.map((point, idx) => {
            const x = getX(idx);
            const yBase = getY(point.endingBalanceMinor);
            const simPoint = simulatedProjections?.[idx];
            const ySim = simPoint ? getY(simPoint.endingBalanceMinor) : null;
            const isSelected = idx === safeIndex;

            return (
              <g
                key={point.monthKey}
                tabIndex={0}
                role="button"
                aria-label={`Inspect ${point.monthKey}: Baseline ${formatMinorToCurrency(
                  point.endingBalanceMinor,
                  currencyCode,
                )}${
                  simPoint
                    ? `, Simulated ${formatMinorToCurrency(
                        simPoint.endingBalanceMinor,
                        currencyCode,
                      )}`
                    : ""
                }`}
                onClick={() => setSelectedIndex(idx)}
                onFocus={() => setSelectedIndex(idx)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    setSelectedIndex(idx);
                  }
                }}
                style={{ cursor: "pointer" }}
              >
                <rect
                  x={x - 18}
                  y={PAD_TOP}
                  width="36"
                  height={plotHeight}
                  fill="transparent"
                />

                {idx % labelStep === 0 && (
                  <text
                    x={x}
                    y={SVG_HEIGHT - 12}
                    textAnchor="middle"
                    fontSize="12"
                    fontWeight={isSelected ? "700" : "500"}
                    fill={
                      isSelected ? "var(--ink-primary)" : "var(--ink-secondary)"
                    }
                    style={{ fontVariantNumeric: "tabular-nums" }}
                  >
                    {point.monthKey}
                  </text>
                )}

                <circle
                  cx={x}
                  cy={yBase}
                  r={isSelected ? 6 : 4.5}
                  fill="var(--light-sea-green)"
                  stroke="var(--white)"
                  strokeWidth="2"
                />

                {ySim !== null && (
                  <rect
                    x={x - (isSelected ? 5.5 : 4)}
                    y={ySim - (isSelected ? 5.5 : 4)}
                    width={isSelected ? 11 : 8}
                    height={isSelected ? 11 : 8}
                    fill="var(--amber-glow)"
                    stroke="var(--white)"
                    strokeWidth="1.5"
                  />
                )}
              </g>
            );
          })}
        </svg>
      </div>

      <div className="legend-list">
        <span className="legend-item">
          <span
            className="legend-swatch"
            style={{ backgroundColor: "var(--light-sea-green)" }}
            aria-hidden="true"
          />
          <span>Projected Baseline (solid)</span>
        </span>

        {simulatedProjections && (
          <span className="legend-item">
            <span
              className="legend-swatch"
              style={{ backgroundColor: "var(--amber-glow)" }}
              aria-hidden="true"
            />
            <span>Simulated What-If (dashed)</span>
          </span>
        )}
      </div>
    </div>
  );
}
