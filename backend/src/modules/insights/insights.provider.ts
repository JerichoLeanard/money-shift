import { env } from "../../config/env";
import { StructuredAdvicePayload } from "./insights.repository";

/**
 * Strictly anonymized financial summary passed to free-tier LLMs.
 * Contains ZERO raw transactions, merchant names, account names, or user PII.
 */
export interface AnonymizedFinancialSnapshot {
  currencyCode: string;
  monthKey: string;
  liquidBalanceMajor: string;
  monthlyTotals: {
    incomeMajor: string;
    totalExpenseMajor: string;
    essentialMajor: string;
    luxuryMajor: string;
    uncategorizedMajor: string;
    netSavingsMajor: string;
    savingsRatePct: number | null;
    essentialSharePct: number;
    luxurySharePct: number;
    expenseMomChangePct: number | null;
  };
  budgetAlerts: Array<{
    categoryName: string;
    spendingClass: "ESSENTIAL" | "LUXURY" | null;
    pctUsed: number;
    status: "WARNING" | "EXCEEDED";
  }>;
  forecastOutlook: {
    confidenceLevel: "LOW" | "MEDIUM" | "HIGH";
    historicalMonthsUsed: number;
    hasNegativeRunway: boolean;
    firstDeficitMonth: string | null;
    month3EndingMajor: string | null;
    month6EndingMajor: string | null;
    month12EndingMajor: string | null;
  };
}

export interface LlmGenerationResult {
  provider: string;
  model: string;
  payload: StructuredAdvicePayload;
  fallbackReason?: string;
}

function buildSystemPrompt(): string {
  return [
    "You are Money Shift's deterministic financial insight assistant.",
    "You receive ONLY pre-computed, anonymized financial aggregates. Never invent or recalculate numbers that contradict the input JSON.",
    "Respond ONLY with valid JSON matching this exact schema (no markdown fences, no extra keys):",
    "{",
    '  "budgetHealth": "2-3 concise sentences evaluating spending mix (Essential vs Luxury) and any categories near or over budget caps.",',
    '  "incomeTrajectory": "2-3 concise sentences evaluating monthly income, net savings rate, and month-over-month spending trend.",',
    '  "forecastInterpretation": "2-3 concise sentences interpreting the 3/6/12-month cashflow runway trajectory and confidence level.",',
    '  "actionableAdvice": ["Specific action 1 based on the figures", "Specific action 2", "Specific action 3"]',
    "}",
  ].join("\n");
}

function parseAdviceJson(rawText: string): StructuredAdvicePayload {
  const cleaned = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "")
    .trim();

  const parsed = JSON.parse(cleaned) as Partial<StructuredAdvicePayload>;
  if (
    typeof parsed.budgetHealth !== "string" ||
    typeof parsed.incomeTrajectory !== "string" ||
    typeof parsed.forecastInterpretation !== "string" ||
    !Array.isArray(parsed.actionableAdvice) ||
    parsed.actionableAdvice.length === 0
  ) {
    throw new Error("LLM response did not match expected advice schema");
  }

  return {
    budgetHealth: parsed.budgetHealth.trim(),
    incomeTrajectory: parsed.incomeTrajectory.trim(),
    forecastInterpretation: parsed.forecastInterpretation.trim(),
    actionableAdvice: parsed.actionableAdvice
      .filter(
        (item): item is string =>
          typeof item === "string" && item.trim().length > 0,
      )
      .slice(0, 4)
      .map((item) => item.trim()),
  };
}

export function buildDeterministicFallback(
  snapshot: AnonymizedFinancialSnapshot,
  fallbackReason?: string,
): LlmGenerationResult {
  const {
    currencyCode,
    monthKey,
    monthlyTotals,
    budgetAlerts,
    forecastOutlook,
  } = snapshot;

  const exceeded = budgetAlerts.filter((b) => b.status === "EXCEEDED");
  const warning = budgetAlerts.filter((b) => b.status === "WARNING");

  let budgetHealth = `For ${monthKey}, expenses totaled ${currencyCode} ${monthlyTotals.totalExpenseMajor} (${monthlyTotals.essentialSharePct}% Essential, ${monthlyTotals.luxurySharePct}% Luxury). `;
  if (exceeded.length > 0) {
    budgetHealth += `${exceeded.map((c) => `${c.categoryName} (${c.pctUsed}%)`).join(", ")} exceeded monthly caps.`;
  } else if (warning.length > 0) {
    budgetHealth += `${warning.map((c) => `${c.categoryName} (${c.pctUsed}%)`).join(", ")} approached 80%+ cap utilization.`;
  } else {
    budgetHealth +=
      "All capped categories remain within safe threshold limits.";
  }

  let incomeTrajectory = `Monthly income reached ${currencyCode} ${monthlyTotals.incomeMajor}, resulting in net cashflow of ${currencyCode} ${monthlyTotals.netSavingsMajor}`;
  if (monthlyTotals.savingsRatePct !== null) {
    incomeTrajectory += ` (${monthlyTotals.savingsRatePct}% savings rate). `;
  } else {
    incomeTrajectory += ". ";
  }
  if (monthlyTotals.expenseMomChangePct !== null) {
    const dir =
      monthlyTotals.expenseMomChangePct > 0 ? "increased" : "decreased";
    incomeTrajectory += `Total spending ${dir} by ${Math.abs(monthlyTotals.expenseMomChangePct)}% compared to the prior month.`;
  } else {
    incomeTrajectory +=
      "Add another month of ledger history to unlock month-over-month expense trend comparisons.";
  }

  let forecastInterpretation = `Starting from ${currencyCode} ${snapshot.liquidBalanceMajor} in liquid reserves (${forecastOutlook.confidenceLevel} confidence across ${forecastOutlook.historicalMonthsUsed} historical month(s)), `;
  if (forecastOutlook.hasNegativeRunway) {
    forecastInterpretation += `baseline cashflow projects a liquid deficit starting in ${forecastOutlook.firstDeficitMonth ?? "an upcoming month"}.`;
  } else {
    forecastInterpretation += `projected liquid balance reaches ${currencyCode} ${forecastOutlook.month3EndingMajor ?? snapshot.liquidBalanceMajor} at Month +3 and ${currencyCode} ${forecastOutlook.month12EndingMajor ?? snapshot.liquidBalanceMajor} at Month +12.`;
  }

  const actionableAdvice: string[] = [];
  if (exceeded.length > 0) {
    actionableAdvice.push(
      `Freeze discretionary spend in ${exceeded[0].categoryName} (${exceeded[0].pctUsed}% of cap) for the rest of ${monthKey}.`,
    );
  }
  if (monthlyTotals.luxurySharePct > 30) {
    actionableAdvice.push(
      `Luxury spending represents ${monthlyTotals.luxurySharePct}% of monthly expenses; test a 15%–20% luxury trim in Forecast What-If scenarios.`,
    );
  }
  if (
    Number(monthlyTotals.netSavingsMajor) > 0 &&
    !forecastOutlook.hasNegativeRunway
  ) {
    actionableAdvice.push(
      `Allocate part of your ${currencyCode} ${monthlyTotals.netSavingsMajor} monthly surplus toward a dedicated liquid reserve or savings wallet.`,
    );
  } else if (forecastOutlook.hasNegativeRunway) {
    actionableAdvice.push(
      `Review active recurring rules and trim discretionary outflows before ${forecastOutlook.firstDeficitMonth ?? "the projected shortfall"} to keep liquid runway positive.`,
    );
  }
  if (actionableAdvice.length === 0) {
    actionableAdvice.push(
      "Maintain current Essential/Luxury allocation and review category caps at the start of next month.",
    );
  }

  return {
    provider: "deterministic",
    model: "rule-engine-v1.1",
    payload: {
      budgetHealth,
      incomeTrajectory,
      forecastInterpretation,
      actionableAdvice,
    },
    ...(fallbackReason ? { fallbackReason } : {}),
  };
}

async function callGeminiFreeTier(
  snapshot: AnonymizedFinancialSnapshot,
): Promise<LlmGenerationResult> {
  const model = env.aiModel || "gemini-2.5-flash";
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(env.aiApiKey)}`;

  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    signal: AbortSignal.timeout(15000),
    body: JSON.stringify({
      systemInstruction: {
        parts: [{ text: buildSystemPrompt() }],
      },
      contents: [
        {
          role: "user",
          parts: [
            {
              text: `Analyze this anonymized monthly financial snapshot and return JSON:\n${JSON.stringify(snapshot)}`,
            },
          ],
        },
      ],
      generationConfig: {
        temperature: 0.2,
        responseMimeType: "application/json",
      },
    }),
  });

  if (!response.ok) {
    throw new Error(`Gemini API HTTP ${response.status}`);
  }

  const data = (await response.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) {
    throw new Error("Gemini API returned empty content");
  }

  return {
    provider: "gemini",
    model,
    payload: parseAdviceJson(text),
  };
}

async function callGroqFreeTier(
  snapshot: AnonymizedFinancialSnapshot,
): Promise<LlmGenerationResult> {
  const model = env.aiModel || "openai/gpt-oss-120b";
  const response = await fetch(
    "https://api.groq.com/openai/v1/chat/completions",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${env.aiApiKey}`,
      },
      signal: AbortSignal.timeout(15000),
      body: JSON.stringify({
        model,
        temperature: 0.2,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: buildSystemPrompt() },
          {
            role: "user",
            content: `Analyze this anonymized monthly financial snapshot and return JSON:\n${JSON.stringify(snapshot)}`,
          },
        ],
      }),
    },
  );

  if (!response.ok) {
    throw new Error(`Groq API HTTP ${response.status}`);
  }

  const data = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const text = data.choices?.[0]?.message?.content;
  if (!text) {
    throw new Error("Groq API returned empty content");
  }

  return {
    provider: "groq",
    model,
    payload: parseAdviceJson(text),
  };
}

export async function generateAdvisorInsight(
  snapshot: AnonymizedFinancialSnapshot,
): Promise<LlmGenerationResult> {
  if (!env.aiApiKey || !env.aiProvider) {
    return buildDeterministicFallback(snapshot);
  }

  try {
    if (env.aiProvider === "gemini") {
      return await callGeminiFreeTier(snapshot);
    }
    if (env.aiProvider === "groq") {
      return await callGroqFreeTier(snapshot);
    }
    return buildDeterministicFallback(
      snapshot,
      `Unsupported AI_PROVIDER '${env.aiProvider}'; using deterministic advisor.`,
    );
  } catch (err) {
    const reason =
      err instanceof Error
        ? `Free-tier LLM unavailable (${err.message}); showing deterministic advisor.`
        : "Free-tier LLM unavailable; showing deterministic advisor.";
    return buildDeterministicFallback(snapshot, reason);
  }
}
