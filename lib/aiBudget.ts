import "server-only";
import type { GenerateContentResponse } from "@google/genai";
import { getAiUsage, recordAiUsage } from "./db";
import { GEMINI_MODEL, generate, geminiEnabled, type GenParams } from "./gemini";
import type { AiKind } from "./types";

/**
 * Every user-triggered AI action (plan generation, one chat message incl. its tool rounds, one upload)
 * is metered to the ai_usage table. There are no per-user or daily limits, so nobody is cut off mid-session;
 * the only stop is the all-time $ cap (GEMINI_TOTAL_BUDGET_USD) protecting the key's total budget. When it
 * is hit the app falls back to its deterministic (non-AI) path. See README "AI budget".
 */
const num = (v: string | undefined, d: number) => (v && !isNaN(Number(v)) ? Number(v) : d);
export const LIMITS = {
  totalBudgetUsd: num(process.env.GEMINI_TOTAL_BUDGET_USD, 9),
  // $ per 1M tokens. Defaults are deliberately conservative; set to your model's list price.
  priceInPerM: num(process.env.GEMINI_PRICE_INPUT_PER_M, 0.5),
  priceOutPerM: num(process.env.GEMINI_PRICE_OUTPUT_PER_M, 3),
};

/** List prices ($ per 1M tokens) for models the app may use; the default model uses GEMINI_PRICE_* env vars. */
const MODEL_PRICES: Record<string, { in: number; out: number }> = {
  "gemini-2.5-flash-lite": { in: 0.1, out: 0.4 },
  "gemini-2.5-flash": { in: 0.3, out: 2.5 },
};
function priceFor(model: string | undefined) {
  return (model && MODEL_PRICES[model]) || { in: LIMITS.priceInPerM, out: LIMITS.priceOutPerM };
}

export class AiLimitError extends Error {}

const today = () => new Date().toISOString().slice(0, 10);

export async function usageSummary() {
  const { today: rows, totalCost } = await getAiUsage(today());
  return {
    enabled: geminiEnabled,
    dayCost: rows.reduce((a, r) => a + r.costUsd, 0),
    totalCost,
    budgetOk: totalCost < LIMITS.totalBudgetUsd,
  };
}

/** Start a metered AI action; throws AiLimitError (with a friendly message) only if AI is off or the all-time budget is spent. */
export async function startAiAction(userId: string, kind: AiKind) {
  if (!geminiEnabled) throw new AiLimitError("AI is not configured on this deployment.");
  const s = await usageSummary();
  if (s.totalCost >= LIMITS.totalBudgetUsd) throw new AiLimitError("This prototype has used up its AI budget.");

  let inputTokens = 0;
  let outputTokens = 0;
  let costUsd = 0;
  return {
    async generate(params: GenParams, maxOutputTokens: number): Promise<GenerateContentResponse> {
      const res = await generate(params, maxOutputTokens);
      const u = res.usageMetadata;
      const inT = u?.promptTokenCount ?? 0;
      const outT = (u?.candidatesTokenCount ?? 0) + (u?.thoughtsTokenCount ?? 0);
      const price = priceFor(params.model || GEMINI_MODEL);
      inputTokens += inT;
      outputTokens += outT;
      costUsd += (inT * price.in + outT * price.out) / 1e6;
      return res;
    },
    async commit() {
      await recordAiUsage({
        id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
        userId, kind, day: today(), inputTokens, outputTokens, costUsd,
      });
      return { inputTokens, outputTokens, costUsd };
    },
  };
}
