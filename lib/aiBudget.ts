import "server-only";
import type { GenerateContentResponse } from "@google/genai";
import { getAiUsage, recordAiUsage } from "./db";
import { generate, geminiEnabled, type GenParams } from "./gemini";
import type { AiKind } from "./types";

/**
 * Guardrails so a small Gemini budget (e.g. $10) lasts. Every user-triggered AI action
 * (plan generation, one chat message incl. its tool rounds, one upload) is metered and checked
 * against per-user daily limits and global daily / all-time $ caps. When a limit is hit the app
 * falls back to its deterministic (non-AI) path instead of calling Gemini.
 * All limits are env-configurable; see README "Gemini budget".
 */
const num = (v: string | undefined, d: number) => (v && !isNaN(Number(v)) ? Number(v) : d);
export const LIMITS = {
  perUserPerDay: {
    plan: num(process.env.GEMINI_MAX_PLANS_PER_DAY, 5),
    chat: num(process.env.GEMINI_MAX_CHATS_PER_DAY, 40),
    upload: num(process.env.GEMINI_MAX_UPLOADS_PER_DAY, 5),
  } as Record<AiKind, number>,
  dailyBudgetUsd: num(process.env.GEMINI_DAILY_BUDGET_USD, 0.75),
  totalBudgetUsd: num(process.env.GEMINI_TOTAL_BUDGET_USD, 9),
  // $ per 1M tokens. Defaults are deliberately conservative; set to your model's list price.
  priceInPerM: num(process.env.GEMINI_PRICE_INPUT_PER_M, 0.5),
  priceOutPerM: num(process.env.GEMINI_PRICE_OUTPUT_PER_M, 3),
};

export class AiLimitError extends Error {}

const today = () => new Date().toISOString().slice(0, 10);

export async function usageSummary(userId: string) {
  const { today: rows, totalCost } = await getAiUsage(today());
  const mine = rows.filter((r) => r.userId === userId);
  const count = (k: AiKind) => mine.filter((r) => r.kind === k).length;
  const dayCost = rows.reduce((a, r) => a + r.costUsd, 0);
  return {
    enabled: geminiEnabled,
    remaining: {
      plan: Math.max(0, LIMITS.perUserPerDay.plan - count("plan")),
      chat: Math.max(0, LIMITS.perUserPerDay.chat - count("chat")),
      upload: Math.max(0, LIMITS.perUserPerDay.upload - count("upload")),
    },
    dayCost,
    totalCost,
    budgetOk: dayCost < LIMITS.dailyBudgetUsd && totalCost < LIMITS.totalBudgetUsd,
  };
}

/** Start a metered AI action; throws AiLimitError (with a friendly message) if over any limit. */
export async function startAiAction(userId: string, kind: AiKind) {
  if (!geminiEnabled) throw new AiLimitError("AI is not configured on this deployment.");
  const s = await usageSummary(userId);
  if (s.totalCost >= LIMITS.totalBudgetUsd) throw new AiLimitError("This prototype has used up its AI budget.");
  if (s.dayCost >= LIMITS.dailyBudgetUsd) throw new AiLimitError("The AI's daily budget is used up. It resets at midnight UTC.");
  if (s.remaining[kind] <= 0) {
    const what = { plan: "plan generations", chat: "AI chat messages", upload: "AI upload readings" }[kind];
    throw new AiLimitError(`You've used today's ${LIMITS.perUserPerDay[kind]} ${what}. They reset at midnight UTC.`);
  }

  let inputTokens = 0;
  let outputTokens = 0;
  return {
    async generate(params: GenParams, maxOutputTokens: number): Promise<GenerateContentResponse> {
      const res = await generate(params, maxOutputTokens);
      const u = res.usageMetadata;
      inputTokens += u?.promptTokenCount ?? 0;
      outputTokens += (u?.candidatesTokenCount ?? 0) + (u?.thoughtsTokenCount ?? 0);
      return res;
    },
    async commit() {
      const costUsd = (inputTokens * LIMITS.priceInPerM + outputTokens * LIMITS.priceOutPerM) / 1e6;
      await recordAiUsage({
        id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
        userId, kind, day: today(), inputTokens, outputTokens, costUsd,
      });
      return { inputTokens, outputTokens, costUsd };
    },
  };
}
