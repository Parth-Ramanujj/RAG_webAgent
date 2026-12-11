// Gemini REST helpers. Default Convex runtime (fetch is available, no "use node").
// Used only by actions in convex/siteBuilder.ts.
// Env: GEMINI_API_KEY (required), optional GEMINI_CHAT_MODEL, GEMINI_EMBED_MODEL.

// Convex Node runtime provides process.env; declare so TS stops complaining
// without pulling in @types/node across the whole project.
declare const process: { env: Record<string, string | undefined> };

const DEFAULT_CHAT = "gemini-2.5-flash";
const DEFAULT_EMBED = "gemini-embedding-001";
const API_BASE = "https://generativelanguage.googleapis.com/v1beta";

function key(): string {
  const k = process.env.GEMINI_API_KEY;
  if (!k) throw new Error("GEMINI_API_KEY is not set in Convex env.");
  return k;
}

function chatModel(): string {
  return process.env.GEMINI_CHAT_MODEL || DEFAULT_CHAT;
}
function embedModel(): string {
  return process.env.GEMINI_EMBED_MODEL || DEFAULT_EMBED;
}

async function gfetchOnce(path: string, body: unknown): Promise<Response> {
  const ctrl = new AbortController();
  // 120s: writing a full page of structured copy can take over a minute.
  const t = setTimeout(() => ctrl.abort(), 120_000);
  try {
    return await fetch(`${API_BASE}/${path}?key=${encodeURIComponent(key())}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
  } finally {
    clearTimeout(t);
  }
}

// How long the server asked us to wait: Retry-After header or the
// RetryInfo "retryDelay": "23s" in a 429 body. Capped so actions stay short.
export function serverDelayMs(header: string | null, body: string): number {
  const h = Number(header);
  if (Number.isFinite(h) && h > 0) return Math.min(h * 1000, 30_000);
  const m = body.match(/"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/);
  return m ? Math.min(Number(m[1]) * 1000, 30_000) : 0;
}

// Retries on transient statuses (429 rate-limit, 5xx overload, network abort).
// Three attempts with jittered backoff (or the server's own delay); permanent
// 4xx errors fail fast.
async function gfetch(path: string, body: unknown): Promise<any> {
  const delays = [0, 1500, 4000];
  let lastErr: unknown;
  let asked = 0;
  for (const base of delays) {
    const wait =
      Math.max(base, asked) * (base ? 0.75 + Math.random() * 0.5 : 1);
    if (wait) await new Promise((r) => setTimeout(r, wait));
    try {
      const res = await gfetchOnce(path, body);
      if (res.ok) return res.json();
      const txt = await res.text().catch(() => "");
      const transient = res.status === 429 || res.status >= 500;
      const err = new Error(
        `Gemini ${path} failed: ${res.status} ${txt.slice(0, 500)}`,
      );
      if (!transient) throw err;
      asked = serverDelayMs(res.headers.get("retry-after"), txt);
      lastErr = err;
    } catch (e) {
      // AbortError (timeout) is transient; TypeErrors (network) too.
      lastErr = e;
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
}

// 768-dim embeddings for one or many texts. Gemini's embedContent returns one
// vector per call; we loop sequentially to keep rate-limit pressure low.
export async function embed(
  texts: string[],
  taskType: "RETRIEVAL_DOCUMENT" | "RETRIEVAL_QUERY" = "RETRIEVAL_DOCUMENT",
): Promise<number[][]> {
  const model = embedModel();
  const out: number[][] = [];
  for (const t of texts) {
    const json = await gfetch(`models/${model}:embedContent`, {
      model: `models/${model}`,
      content: { parts: [{ text: t }] },
      taskType,
      outputDimensionality: 768,
    });
    const v = json?.embedding?.values;
    if (!Array.isArray(v))
      throw new Error("Gemini embed: missing embedding.values");
    out.push(v);
  }
  return out;
}

export interface GenPart {
  text?: string;
  inlineData?: { mimeType: string; data: string };
}

import { hasGroq, groqGenerateText, groqGenerateJson } from "./groq";

export async function generateText(
  parts: GenPart[],
  opts: {
    systemInstruction?: string;
    temperature?: number;
    maxOutputTokens?: number;
    // Fail instead of falling back to Groq (caller will retry Gemini later).
    noFallback?: boolean;
  } = {},
): Promise<string> {
  const body: any = {
    contents: [{ role: "user", parts }],
    generationConfig: {
      temperature: opts.temperature ?? 0.4,
      maxOutputTokens: opts.maxOutputTokens ?? 4096,
    },
  };
  if (opts.systemInstruction) {
    body.systemInstruction = { parts: [{ text: opts.systemInstruction }] };
  }
  try {
    const json = await gfetch(`models/${chatModel()}:generateContent`, body);
    const text = json?.candidates?.[0]?.content?.parts
      ?.map((p: any) => p?.text ?? "")
      .join("")
      .trim();
    if (!text) throw new Error("Gemini: empty response");
    return text;
  } catch (err) {
    // Fall back to Groq when text-only (inlineData like PDFs stays on Gemini).
    const hasInline = parts.some((p) => p.inlineData);
    if (!hasGroq() || hasInline || opts.noFallback) throw err;
    const userText = parts
      .map((p) => p.text || "")
      .join("\n")
      .trim();
    return withCause(err, () =>
      groqGenerateText(opts.systemInstruction, userText, {
        temperature: opts.temperature,
        maxTokens: opts.maxOutputTokens,
      }),
    );
  }
}

// If the Groq fallback also fails, report the Gemini error too — it is the real cause.
async function withCause<T>(
  geminiErr: unknown,
  fn: () => Promise<T>,
): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    const g =
      geminiErr instanceof Error ? geminiErr.message : String(geminiErr);
    const q = e instanceof Error ? e.message : String(e);
    throw new Error(`${g.slice(0, 400)} | Groq fallback: ${q.slice(0, 300)}`, {
      cause: e,
    });
  }
}

// Ask Gemini for JSON matching a response schema (OpenAPI subset).
export async function generateJson<T = unknown>(
  prompt: string,
  responseSchema: unknown,
  systemInstruction?: string,
  // groqHint: extra instruction for the Groq fallback (smaller context and
  // output limits, e.g. "use at most 4 sections").
  opts: { noFallback?: boolean; groqHint?: string; temperature?: number } = {},
): Promise<T> {
  const body: any = {
    contents: [{ role: "user", parts: [{ text: prompt }] }],
    generationConfig: {
      temperature: opts.temperature ?? 0.4,
      responseMimeType: "application/json",
      responseSchema,
    },
  };
  if (systemInstruction) {
    body.systemInstruction = { parts: [{ text: systemInstruction }] };
  }
  try {
    const json = await gfetch(`models/${chatModel()}:generateContent`, body);
    const text: string = json?.candidates?.[0]?.content?.parts
      ?.map((p: any) => p?.text ?? "")
      .join("");
    if (!text) throw new Error("Gemini JSON: empty response");
    return parseJsonLoose<T>(text);
  } catch (err) {
    if (!hasGroq() || opts.noFallback) throw err;
    return withCause(err, () =>
      groqGenerateJson<T>(
        systemInstruction,
        opts.groqHint ? `${prompt}\n\n${opts.groqHint}` : prompt,
        JSON.stringify(responseSchema, null, 2),
      ),
    );
  }
}

function parseJsonLoose<T>(text: string): T {
  try {
    return JSON.parse(text) as T;
  } catch {
    const stripped = text
      .replace(/^```(?:json)?/i, "")
      .replace(/```$/, "")
      .trim();
    return JSON.parse(stripped) as T;
  }
}

// Extract plain text from a base64 PDF using the chat model with inline_data.
export async function pdfToText(base64: string): Promise<string> {
  return generateText(
    [
      { inlineData: { mimeType: "application/pdf", data: base64 } },
      {
        text:
          "Extract all readable text from this PDF. Preserve paragraph breaks. " +
          "Do not summarize, translate, or add commentary — output the raw text only.",
      },
    ],
    { temperature: 0, maxOutputTokens: 8192 },
  );
}
