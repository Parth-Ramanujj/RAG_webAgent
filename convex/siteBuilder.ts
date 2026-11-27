import { v, ConvexError } from "convex/values";
import { action, internalAction } from "./_generated/server";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { chunkText } from "./lib/chunk";
import { embed, generateJson, generateText, pdfToText } from "./gemini";

// ---------- helpers ----------

const MAX_FETCH_BYTES = 500_000;
const MAX_HTML_OUTPUT = 60_000;

async function fetchUrlText(url: string): Promise<string> {
  const res = await fetch(url, {
    redirect: "follow",
    headers: { "User-Agent": "ZyntralSiteBuilder/1.0" },
  });
  if (!res.ok) throw new Error(`Fetch ${url} failed: ${res.status}`);
  const buf = await res.arrayBuffer();
  const bytes = new Uint8Array(buf.slice(0, MAX_FETCH_BYTES));
  const html = new TextDecoder("utf-8", { fatal: false }).decode(bytes);
  // crude HTML → text: drop scripts/styles, strip tags, collapse whitespace.
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

async function blobToBase64(blob: Blob): Promise<string> {
  const buf = new Uint8Array(await blob.arrayBuffer());
  // Chunked btoa to avoid stack blow-up on large PDFs.
  let bin = "";
  const chunk = 0x8000;
  for (let i = 0; i < buf.length; i += chunk) {
    bin += String.fromCharCode.apply(
      null,
      Array.from(buf.subarray(i, i + chunk)),
    );
  }
  return btoa(bin);
}

function digest(sources: { name: string; text: string }[]): string {
  // ~2-3k char summary fed into the site-generation prompt.
  const snippets = sources.map((s) => {
    const head = s.text.slice(0, 1500);
    return `### ${s.name}\n${head}`;
  });
  return snippets.join("\n\n").slice(0, 8_000);
}

// JSON schema for template mode (OpenAPI subset the Gemini API understands).
const SITE_SCHEMA = {
  type: "object",
  properties: {
    name: { type: "string" },
    tagline: { type: "string" },
    themeColor: { type: "string" }, // hex like "#22c55e"
    hero: {
      type: "object",
      properties: {
        title: { type: "string" },
        subtitle: { type: "string" },
        cta: { type: "string" },
      },
      required: ["title", "subtitle", "cta"],
    },
    about: { type: "string" },
    features: {
      type: "array",
      items: {
        type: "object",
        properties: {
          title: { type: "string" },
          desc: { type: "string" },
        },
        required: ["title", "desc"],
      },
    },
    faq: {
      type: "array",
      items: {
        type: "object",
        properties: {
          q: { type: "string" },
          a: { type: "string" },
        },
        required: ["q", "a"],
      },
    },
    contact: { type: "string" },
    chatGreeting: { type: "string" },
  },
  required: [
    "name",
    "tagline",
    "themeColor",
    "hero",
    "about",
    "features",
    "faq",
    "contact",
    "chatGreeting",
  ],
};

function stripCodeFences(s: string): string {
  return s
    .replace(/^\s*```(?:html)?\s*/i, "")
    .replace(/```\s*$/i, "")
    .trim();
}

// ---------- build action ----------

export const build = internalAction({
  args: {
    siteId: v.id("sites"),
    sources: v.array(
      v.union(
        v.object({
          kind: v.literal("text"),
          name: v.string(),
          text: v.string(),
        }),
        v.object({
          kind: v.literal("pdf"),
          name: v.string(),
          storageId: v.id("_storage"),
        }),
        v.object({ kind: v.literal("url"), url: v.string() }),
      ),
    ),
  },
  handler: async (ctx, args) => {
    try {
      const site = await ctx.runQuery(internal.sites._getSite, {
        siteId: args.siteId,
      });
      if (!site) return;

      // 1. Sources → text
      await ctx.runMutation(internal.sites.setStage, {
        siteId: args.siteId,
        stage: "Reading sources",
      });
      const docs: { name: string; text: string }[] = [];
      for (const s of args.sources) {
        if (s.kind === "text") {
          docs.push({ name: s.name || "Pasted", text: s.text });
        } else if (s.kind === "pdf") {
          const blob = await ctx.storage.get(s.storageId);
          if (!blob) throw new Error(`PDF missing: ${s.name}`);
          const b64 = await blobToBase64(blob);
          const text = await pdfToText(b64);
          docs.push({ name: s.name, text });
          await ctx.storage.delete(s.storageId).catch(() => {});
        } else {
          const text = await fetchUrlText(s.url);
          docs.push({ name: s.url, text });
        }
      }

      // 2. Chunk + embed
      await ctx.runMutation(internal.sites.setStage, {
        siteId: args.siteId,
        stage: "Building knowledge base",
      });
      const BATCH = 16;
      for (const d of docs) {
        const chunks = chunkText(d.text, 1000, 150);
        if (chunks.length === 0) continue;
        for (let i = 0; i < chunks.length; i += BATCH) {
          const slice = chunks.slice(i, i + BATCH);
          const vectors = await embed(slice, "RETRIEVAL_DOCUMENT");
          const items = slice.map((text, j) => ({
            text,
            source: d.name,
            embedding: vectors[j],
          }));
          await ctx.runMutation(internal.sites.saveChunks, {
            siteId: args.siteId,
            items,
          });
        }
      }

      // 3. Generate the site itself.
      await ctx.runMutation(internal.sites.setStage, {
        siteId: args.siteId,
        stage: "Generating website",
      });
      const dig = digest(docs);
      if (site.mode === "template") {
        const json = await generateJson(
          `User prompt:\n${site.prompt}\n\nSource excerpts:\n${dig}\n\n` +
            `Build a concise, trustworthy marketing site tailored to this content. ` +
            `themeColor must be a hex colour that fits the subject.`,
          SITE_SCHEMA,
          "You design clean, factual landing pages. Only use facts from the sources or prompt; invent nothing.",
        );
        await ctx.runMutation(internal.sites.finish, {
          siteId: args.siteId,
          content: JSON.stringify(json),
        });
      } else {
        const raw = await generateText(
          [
            {
              text:
                `User prompt:\n${site.prompt}\n\nSource excerpts:\n${dig}\n\n` +
                `Return ONE self-contained HTML document for a landing page about this. ` +
                `Rules: inline CSS only (no external stylesheets or scripts), no <script> tags, ` +
                `semantic HTML, responsive, dark background with a complementary accent colour, ` +
                `include hero / about / features / FAQ / contact sections. ` +
                `Do NOT include a chat widget — the host adds one. ` +
                `Output raw HTML only, starting with <!doctype html>.`,
            },
          ],
          {
            systemInstruction:
              "You write a single polished HTML landing page. Only use facts from the sources or prompt; invent nothing.",
            maxOutputTokens: 8192,
          },
        );
        const html = stripCodeFences(raw).slice(0, MAX_HTML_OUTPUT);
        await ctx.runMutation(internal.sites.finish, {
          siteId: args.siteId,
          html,
        });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      await ctx.runMutation(internal.sites.fail, {
        siteId: args.siteId,
        error: msg,
      });
    }
  },
});

// ---------- chat action (public) ----------

export const chat = action({
  args: {
    slug: v.string(),
    question: v.string(),
    history: v.optional(
      v.array(
        v.object({
          role: v.union(v.literal("user"), v.literal("assistant")),
          text: v.string(),
        }),
      ),
    ),
  },
  handler: async (
    ctx,
    args,
  ): Promise<{ answer: string; sources: string[] }> => {
    const q = args.question.trim();
    if (!q) throw new ConvexError("Empty question.");
    if (q.length > 1000) throw new ConvexError("Question is too long.");

    const site = await ctx.runQuery(internal.sites.resolveSlug, {
      slug: args.slug,
    });
    if (!site) throw new ConvexError("Site not found or not ready.");

    await ctx.runMutation(internal.sites.recordChatHit, { siteId: site._id });

    const [qVec] = await embed([q], "RETRIEVAL_QUERY");
    const hits = await ctx.vectorSearch("site_chunks", "by_embedding", {
      vector: qVec,
      limit: 6,
      filter: (f) => f.eq("siteId", site._id),
    });
    const ids = hits.map((h) => h._id as Id<"site_chunks">);
    const chunks = await ctx.runQuery(internal.sites.getChunks, { ids });

    const historyText = (args.history || [])
      .slice(-6)
      .map((m) => `${m.role === "user" ? "User" : "Assistant"}: ${m.text}`)
      .join("\n");
    const contextText = chunks
      .map((c, i) => `[${i + 1}] (${c.source})\n${c.text}`)
      .join("\n\n");

    const system =
      `You are the website chatbot for "${site.name}". ` +
      `Answer ONLY from the provided context. ` +
      `If the answer is not in the context, say you don't know based on the available information. ` +
      `Be concise and cite source numbers like [1], [2] when helpful.`;

    const prompt =
      (historyText ? `Conversation so far:\n${historyText}\n\n` : "") +
      `Context:\n${contextText || "(no relevant context found)"}\n\n` +
      `Question: ${q}\n\nAnswer:`;

    const answer = await generateText([{ text: prompt }], {
      systemInstruction: system,
      temperature: 0.3,
      maxOutputTokens: 1024,
    });

    const uniqueSources = Array.from(new Set(chunks.map((c) => c.source)));
    return { answer, sources: uniqueSources };
  },
});
