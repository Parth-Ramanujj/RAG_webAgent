// NVIDIA Nemotron reranker. Takes a query + passages, returns the passages
// re-ordered by relevance (higher-quality top-K than cosine alone).
// Env: NVIDIA_API_KEY, optional NVIDIA_RERANK_MODEL.

declare const process: { env: Record<string, string | undefined> };

const DEFAULT_MODEL = "nvidia/nemotron-3.5-rerank-8b";
const API =
  "https://ai.api.nvidia.com/v1/retrieval/nvidia/nemotron-3.5-rerank-8b/reranking";

export function hasRerank(): boolean {
  return !!process.env.NVIDIA_API_KEY;
}

// Returns indices of `passages` sorted best→worst, trimmed to `topK`.
// Silent fallback on any failure: returns the original order (RAG still works,
// just with vector-only ranking).
export async function rerank(
  query: string,
  passages: string[],
  topK: number,
): Promise<number[]> {
  if (!hasRerank() || passages.length <= topK) {
    return passages.map((_, i) => i).slice(0, topK);
  }
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 20_000);
  try {
    const res = await fetch(API, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.NVIDIA_API_KEY}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        model: process.env.NVIDIA_RERANK_MODEL || DEFAULT_MODEL,
        query: { text: query },
        passages: passages.map((text) => ({ text })),
      }),
      signal: ctrl.signal,
    });
    if (!res.ok) throw new Error(`NVIDIA rerank ${res.status}`);
    const json = await res.json();
    // Response shape: { rankings: [{ index, logit }, ...] }
    const rankings: { index: number; logit?: number }[] = json?.rankings ?? [];
    if (!rankings.length) throw new Error("NVIDIA rerank: empty rankings");
    return rankings.slice(0, topK).map((r) => r.index);
  } catch {
    // Degrade gracefully — keep original cosine order.
    return passages.map((_, i) => i).slice(0, topK);
  } finally {
    clearTimeout(t);
  }
}
