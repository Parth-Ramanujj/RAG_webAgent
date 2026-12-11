// Groq fallback for text generation. OpenAI-compatible endpoint.
// Env: GROQ_API_KEY, optional GROQ_CHAT_MODEL (default openai/gpt-oss-120b).
// Groq has no embeddings — Gemini stays the only embeddings provider.

declare const process: { env: Record<string, string | undefined> };

// llama-3.3-70b-versatile was retired by Groq (404 model_not_found).
const DEFAULT_MODEL = "openai/gpt-oss-120b";
const API = "https://api.groq.com/openai/v1/chat/completions";

export function hasGroq(): boolean {
  return !!process.env.GROQ_API_KEY;
}

async function call(body: Record<string, unknown>): Promise<string> {
  const key = process.env.GROQ_API_KEY;
  if (!key) throw new Error("GROQ_API_KEY not set");
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 60_000);
  try {
    const res = await fetch(API, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${key}`,
      },
      body: JSON.stringify({
        model: process.env.GROQ_CHAT_MODEL || DEFAULT_MODEL,
        ...body,
      }),
      signal: ctrl.signal,
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => "");
      throw new Error(`Groq ${res.status}: ${txt.slice(0, 500)}`);
    }
    const json = await res.json();
    const content: string | undefined = json?.choices?.[0]?.message?.content;
    if (!content) throw new Error("Groq: empty response");
    return content.trim();
  } finally {
    clearTimeout(t);
  }
}

export async function groqGenerateText(
  systemInstruction: string | undefined,
  userPrompt: string,
  opts: { temperature?: number; maxTokens?: number } = {},
): Promise<string> {
  const messages: { role: string; content: string }[] = [];
  if (systemInstruction)
    messages.push({ role: "system", content: systemInstruction });
  messages.push({ role: "user", content: userPrompt });
  return call({
    messages,
    temperature: opts.temperature ?? 0.4,
    // Groq counts max_tokens against its per-minute token limit, so a
    // Gemini-sized budget would be rejected outright.
    max_tokens: Math.min(opts.maxTokens ?? 4096, 8000),
  });
}

export async function groqGenerateJson<T = unknown>(
  systemInstruction: string | undefined,
  userPrompt: string,
  schemaHint: string,
): Promise<T> {
  // shortcut: Groq supports response_format json_object but not full schema;
  // we pass the schema as text and ask the model to match it.
  const sys =
    (systemInstruction ? systemInstruction + "\n\n" : "") +
    `Reply with a single JSON object matching this shape exactly:\n${schemaHint}`;
  const raw = await call({
    messages: [
      { role: "system", content: sys },
      { role: "user", content: userPrompt },
    ],
    temperature: 0.3,
    max_tokens: 8000,
    response_format: { type: "json_object" },
  });
  return JSON.parse(raw) as T;
}
