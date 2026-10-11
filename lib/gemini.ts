import { GoogleGenAI, ThinkingLevel, type GenerateContentParameters, type GenerateContentResponse } from "@google/genai";
import { STANFORD_MODEL, stanfordEnabled, stanfordGenerate } from "./stanfordGateway";

/**
 * LLM client + model config. Server-only (never import from a client component).
 * Two interchangeable backends, same request/response shapes everywhere else in the app:
 *   - Stanford AI API Gateway (OpenAI-compatible) when STANFORD_AI_API_KEY is set — preferred
 *   - Google Gemini API directly when GEMINI_API_KEY is set
 * Cost controls live here (thinking off/minimal, output caps) and in lib/aiBudget.ts (limits).
 */
export const AI_PROVIDER: "stanford" | "gemini" | "none" = stanfordEnabled ? "stanford" : process.env.GEMINI_API_KEY ? "gemini" : "none";
export const GEMINI_MODEL = AI_PROVIDER === "stanford" ? STANFORD_MODEL : process.env.GEMINI_MODEL || "gemini-flash-latest";
/** True when any AI backend is configured (name kept for history: the app was built on Gemini). */
export const geminiEnabled = AI_PROVIDER !== "none";

let ai: GoogleGenAI | null = null;
export function gemini(): GoogleGenAI {
  if (!process.env.GEMINI_API_KEY) throw new Error("GEMINI_API_KEY is not set");
  if (!ai) ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
  return ai;
}

/**
 * Thinking tokens are billed as output tokens, so keep them minimal by default.
 * Gemini 2.x models take a token budget (0 = off); Gemini 3+ take a level.
 * GEMINI_THINKING = off | minimal (default) | low
 */
function thinkingConfig() {
  const mode = (process.env.GEMINI_THINKING || "minimal").toLowerCase();
  if (/gemini-2\./.test(GEMINI_MODEL)) return { thinkingBudget: mode === "low" ? 512 : 0 };
  return { thinkingLevel: mode === "low" ? ThinkingLevel.LOW : ThinkingLevel.MINIMAL };
}

export type GenParams = Omit<GenerateContentParameters, "model"> & { model?: string };

let thinkingUnsupported = false;
/** generateContent with cost-saving defaults; retries once without thinkingConfig if the model rejects it. */
export async function generate(params: GenParams, maxOutputTokens: number): Promise<GenerateContentResponse> {
  const base: GenerateContentParameters = { ...params, model: params.model ?? GEMINI_MODEL, config: { maxOutputTokens, ...params.config } };
  if (AI_PROVIDER === "stanford") return stanfordGenerate(base, maxOutputTokens);
  if (!thinkingUnsupported) {
    try {
      return await gemini().models.generateContent({ ...base, config: { ...base.config, thinkingConfig: thinkingConfig() } });
    } catch (e) {
      if (!/think/i.test(String((e as Error).message))) throw e;
      thinkingUnsupported = true;
    }
  }
  return gemini().models.generateContent(base);
}

export function parseJSON<T>(res: GenerateContentResponse): T {
  // some gateway models wrap JSON in ```json fences
  const text = (res.text ?? "").trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new Error(`Model returned invalid JSON: ${text.slice(0, 200)}`);
  }
}

/** One-shot JSON call (used by the optional `--use-gemini` scripts). */
export async function generateJSON<T>(opts: { system: string; prompt: string; schema: unknown; temperature?: number; maxOutputTokens?: number }): Promise<T> {
  const res = await generate(
    {
      model: GEMINI_MODEL,
      contents: opts.prompt,
      config: { systemInstruction: opts.system, responseMimeType: "application/json", responseJsonSchema: opts.schema, temperature: opts.temperature ?? 0.4 },
    },
    opts.maxOutputTokens ?? 8000,
  );
  return parseJSON<T>(res);
}
