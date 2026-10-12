import type { Content, FunctionCall, GenerateContentParameters, GenerateContentResponse, Part, Tool } from "@google/genai";

/**
 * Adapter for the Stanford AI API Gateway (https://uit.stanford.edu/service/ai-api-gateway),
 * an OpenAI-compatible endpoint (POST {base}/chat/completions, Bearer key) that serves Gemini,
 * Claude, GPT, etc. The rest of the app speaks the @google/genai request/response shapes, so this
 * file translates a Gemini-style request into a chat-completions call and the reply back into a
 * Gemini-style response (text, functionCalls, candidates[0].content, usageMetadata).
 */
export const STANFORD_BASE_URL = (process.env.STANFORD_AI_BASE_URL || "https://aiapi-prod.stanford.edu/v1").replace(/\/$/, "");
export const STANFORD_MODEL = process.env.STANFORD_AI_MODEL || "";
export const stanfordEnabled = Boolean(process.env.STANFORD_AI_API_KEY);

/* eslint-disable @typescript-eslint/no-explicit-any */
type OAMessage =
  | { role: "system" | "user"; content: string }
  | { role: "assistant"; content: string | null; tool_calls?: any[] }
  | { role: "tool"; tool_call_id: string; content: string };

let callSeq = 0;
const callId = (c: FunctionCall) => c.id || `call_${c.name}_${++callSeq}`;

function textOf(parts: Part[] = []) {
  return parts.map((p) => p.text ?? "").filter(Boolean).join("\n");
}

function toMessages(params: GenerateContentParameters): OAMessage[] {
  const msgs: OAMessage[] = [];
  const sys = params.config?.systemInstruction;
  if (sys) msgs.push({ role: "system", content: typeof sys === "string" ? sys : textOf((sys as Content).parts) });

  const contents = params.contents;
  if (typeof contents === "string") {
    msgs.push({ role: "user", content: contents });
    return msgs;
  }
  // tool-call ids must line up between the assistant turn and the tool results that answer it
  const pendingIds: string[] = [];
  for (const c of (Array.isArray(contents) ? contents : [contents]) as Content[]) {
    const parts = c.parts ?? [];
    const calls = parts.filter((p) => p.functionCall).map((p) => p.functionCall!);
    const results = parts.filter((p) => p.functionResponse).map((p) => p.functionResponse!);
    if (c.role === "model") {
      const tool_calls = calls.map((fc) => {
        const id = callId(fc);
        pendingIds.push(id);
        return { id, type: "function", function: { name: fc.name, arguments: JSON.stringify(fc.args ?? {}) } };
      });
      msgs.push({ role: "assistant", content: textOf(parts) || null, ...(tool_calls.length ? { tool_calls } : {}) });
    } else if (results.length) {
      for (const r of results) {
        msgs.push({ role: "tool", tool_call_id: r.id || pendingIds.shift() || `call_${r.name}`, content: JSON.stringify(r.response ?? {}) });
      }
    } else {
      msgs.push({ role: "user", content: textOf(parts) });
    }
  }
  return msgs;
}

function toTools(tools: unknown) {
  const decls = ((tools ?? []) as Tool[]).flatMap((t) => t.functionDeclarations ?? []);
  if (!decls.length) return undefined;
  return decls.map((d) => ({
    type: "function",
    function: { name: d.name, description: d.description ?? "", parameters: d.parametersJsonSchema ?? d.parameters ?? { type: "object", properties: {} } },
  }));
}

async function post(body: any): Promise<any> {
  const res = await fetch(`${STANFORD_BASE_URL}/chat/completions`, {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.STANFORD_AI_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`Stanford AI Gateway ${res.status}: ${text.slice(0, 300)}`);
  if (process.env.DEBUG_AI) console.error("[gateway raw]", text.slice(0, 2000));
  return JSON.parse(text);
}

let jsonSchemaUnsupported = false;

export async function stanfordGenerate(params: GenerateContentParameters, maxOutputTokens: number): Promise<GenerateContentResponse> {
  const model = params.model || STANFORD_MODEL;
  if (!model) throw new Error("Set STANFORD_AI_MODEL to a model your gateway key can use (see README).");
  const cfg = params.config ?? {};
  const body: any = {
    model,
    messages: toMessages(params),
    max_tokens: maxOutputTokens,
    stream: false,
  };
  if (cfg.temperature != null) body.temperature = cfg.temperature;
  // Thinking tokens bill as output and can eat the reply budget. GEMINI_THINKING off/minimal -> none.
  if (/gemini/i.test(model)) {
    const mode = (process.env.GEMINI_THINKING || "minimal").toLowerCase();
    body.reasoning_effort = mode === "low" ? "low" : "none";
  }
  const tools = toTools(cfg.tools);
  if (tools) body.tools = tools;
  // Gemini's "ANY" function-calling mode = OpenAI's tool_choice "required"
  const mode = (cfg.toolConfig as any)?.functionCallingConfig?.mode;
  if (tools && (mode === "ANY" || mode === "any")) body.tool_choice = "required";

  const wantsJSON = cfg.responseMimeType === "application/json";
  let data: any;
  if (wantsJSON && cfg.responseJsonSchema && !jsonSchemaUnsupported) {
    try {
      data = await post({ ...body, response_format: { type: "json_schema", json_schema: { name: "output", schema: cfg.responseJsonSchema } } });
    } catch (e) {
      if (!/response_format|json_schema|schema/i.test(String((e as Error).message))) throw e;
      jsonSchemaUnsupported = true;
    }
  }
  if (!data) {
    if (wantsJSON) {
      // fallback: plain JSON mode with the schema spelled out in the system prompt
      const schemaNote = cfg.responseJsonSchema ? `\n\nRespond with ONLY a JSON object matching this JSON Schema:\n${JSON.stringify(cfg.responseJsonSchema)}` : "\n\nRespond with ONLY JSON.";
      body.messages = [...body.messages];
      if (body.messages[0]?.role === "system") body.messages[0] = { ...body.messages[0], content: body.messages[0].content + schemaNote };
      else body.messages.unshift({ role: "system", content: schemaNote.trim() });
      body.response_format = { type: "json_object" };
    }
    data = await post(body);
  }

  const msg = data.choices?.[0]?.message ?? {};
  const functionCalls: FunctionCall[] = (msg.tool_calls ?? []).map((tc: any) => {
    let args: Record<string, unknown> = {};
    try {
      args = JSON.parse(tc.function?.arguments || "{}");
    } catch {
      /* leave empty */
    }
    return { id: tc.id, name: tc.function?.name, args };
  });
  const parts: Part[] = [...(msg.content ? [{ text: msg.content }] : []), ...functionCalls.map((fc) => ({ functionCall: fc }))];

  return {
    text: msg.content ?? "",
    functionCalls: functionCalls.length ? functionCalls : undefined,
    candidates: [{ content: { role: "model", parts } }],
    usageMetadata: { promptTokenCount: data.usage?.prompt_tokens ?? 0, candidatesTokenCount: data.usage?.completion_tokens ?? 0 },
  } as unknown as GenerateContentResponse;
}
/* eslint-enable @typescript-eslint/no-explicit-any */
