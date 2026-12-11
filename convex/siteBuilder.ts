import { v, ConvexError } from "convex/values";
import { action, internalAction } from "./_generated/server";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { chunkText } from "./lib/chunk";
import { embed, generateJson, generateText, pdfToText } from "./gemini";
import { rerank } from "./nvidia";
import {
  SECTION_TYPES,
  normPlan,
  normSections,
  renderSite,
} from "./lib/siteRender";

// ---------- helpers ----------

const MAX_FETCH_BYTES = 500_000;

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

function digest(
  sources: { name: string; text: string }[],
  perSource = 1500,
  total = 8_000,
): string {
  // Source excerpts fed into the site-generation prompt.
  const snippets = sources.map((s) => {
    const head = s.text.slice(0, perSource);
    return `### ${s.name}\n${head}`;
  });
  return snippets.join("\n\n").slice(0, total);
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

// ---------- pro site: plan -> write each page -> render ----------
// The model plans the site and writes every page as structured JSON; the
// design system in lib/siteRender.ts turns that into the final HTML.

const str = { type: "string" };
const CTA_SCHEMA = {
  type: "object",
  properties: { label: str, target: str },
  required: ["label", "target"],
};
const SECTION_ENUM = { type: "string", enum: [...SECTION_TYPES] };

const PLAN_SCHEMA = {
  type: "object",
  properties: {
    tagline: str,
    lang: str, // BCP-47 code of the site copy, e.g. "en", "hi", "gu"
    primary: str, // brand colour, hex like "#2563eb"
    mode: { type: "string", enum: ["dark", "light"] },
    font: { type: "string", enum: ["sans", "geometric", "serif"] },
    navCta: CTA_SCHEMA,
    askLabel: str,
    chatGreeting: str,
    footerNote: str,
    contact: {
      type: "object",
      properties: { email: str, phone: str, address: str },
    },
    pages: {
      type: "array",
      items: {
        type: "object",
        properties: {
          slug: str,
          title: str,
          purpose: str,
          sections: { type: "array", items: SECTION_ENUM },
        },
        required: ["slug", "title", "purpose", "sections"],
      },
    },
  },
  required: [
    "tagline",
    "lang",
    "primary",
    "mode",
    "font",
    "navCta",
    "askLabel",
    "chatGreeting",
    "pages",
  ],
};

export const PAGE_SCHEMA = {
  type: "object",
  properties: {
    sections: {
      type: "array",
      items: {
        type: "object",
        properties: {
          type: SECTION_ENUM,
          eyebrow: str,
          heading: str,
          subheading: str,
          body: str,
          items: {
            type: "array",
            items: {
              type: "object",
              properties: {
                icon: str,
                title: str,
                text: str,
                meta: str,
                points: { type: "array", items: str },
                highlight: { type: "boolean" },
              },
              // Gemini omits optional fields, so everything is required;
              // the model sends "" / [] where a field does not apply.
              required: [
                "icon",
                "title",
                "text",
                "meta",
                "points",
                "highlight",
              ],
            },
          },
          primaryCta: CTA_SCHEMA,
          secondaryCta: CTA_SCHEMA,
        },
        required: [
          "type",
          "eyebrow",
          "heading",
          "subheading",
          "body",
          "items",
          "primaryCta",
        ],
      },
    },
  },
  required: ["sections"],
};

export const PRO_SYSTEM =
  "You are a senior brand strategist, conversion copywriter and web designer building a production-quality website. " +
  "Write specific, confident, benefit-led copy — never filler or lorem ipsum. " +
  "Use ONLY facts from the user's prompt and the source material. Never invent prices, plans, testimonials, " +
  "customer names, statistics, awards, addresses, phone numbers or emails. " +
  "Write all copy in the language the user's prompt is written in.";

export const SECTION_GUIDE =
  `How to fill each section type:\n` +
  `- hero: eyebrow (short tag), heading (max 9 words; wrap 1-3 key words in *asterisks*), subheading (1-2 sentences), primaryCta, secondaryCta. On the home page also give items: 3 highlights {icon: one emoji, title, text}.\n` +
  `- features: eyebrow, heading, subheading, items: 3-6 {icon: one emoji, title, text (1-2 sentences)}.\n` +
  `- steps: heading, subheading, items: 3-5 ordered {title, text}.\n` +
  `- stats: heading, items: 3-4 {title: the figure, text: its label}. Real figures from the sources only.\n` +
  `- pricing: heading, subheading, primaryCta, items: one per plan {title: plan name, meta: price like "$9/mo", text: one-line summary, points: what is included, highlight: true on the recommended plan}. Real plans only.\n` +
  `- testimonials: heading, items: {text: the quote, title: person, meta: role or company}. Real quotes from the sources only.\n` +
  `- faq: heading, items: 4-8 {title: question, text: answer}.\n` +
  `- content: eyebrow, heading, body (2-4 short paragraphs separated by blank lines), optional items: 3-5 key points {title, text}.\n` +
  `- cta: heading, subheading, primaryCta.\n` +
  `- contact: heading, subheading (contact details are inserted automatically).`;

async function buildProSite(
  site: { name: string; prompt: string },
  sources: string,
  onStage: (stage: string) => Promise<void>,
): Promise<{ html: string; accent: string; greeting: string }> {
  const brief =
    `Site name: ${site.name}\n\nUser prompt:\n${site.prompt}\n\n` +
    `Source material:\n${sources || "(none provided — rely on the prompt)"}`;

  await onStage("Planning website");
  const plan = normPlan(
    await generateJson(
      `${brief}\n\nPlan this website.\n` +
        `- pages: 3 to 5 pages that fit this subject (for example features/services/menu, pricing, about, faq, contact). ` +
        `The first page is the home page with slug "home". title is the short nav label (1-2 words). purpose is one sentence.\n` +
        `- sections: the ordered section types for each page, chosen from: ${SECTION_TYPES.join(", ")}. ` +
        `Home: 5-7 sections, starting with hero and ending with cta. Other pages: 3-5 sections, starting with hero.\n` +
        `- Use pricing, testimonials and stats ONLY where the source material contains real data for them.\n` +
        `- primary: one vivid brand colour (hex) that suits the subject. mode: "light" or "dark", whichever suits the brand. font: sans, geometric or serif.\n` +
        `- navCta: the main call to action; target is a page slug or "chat" (opens the site's AI assistant).\n` +
        `- askLabel: a short button label inviting visitors to ask the AI assistant. chatGreeting: the assistant's one-line welcome.\n` +
        `- contact: only details that appear in the sources; otherwise leave empty. lang: language code of the copy.`,
      PLAN_SCHEMA,
      PRO_SYSTEM,
    ),
    site.name,
  );

  await onStage(`Writing ${plan.pages.length} pages`);
  const siteMap = plan.pages.map((p) => `${p.slug} (${p.title})`).join(", ");
  const pages = await Promise.all(
    plan.pages.map(async (p, i) => {
      try {
        const raw = await generateJson(
          `${brief}\n\nTagline: ${plan.tagline}\nPages on this site: ${siteMap}\n\n` +
            `Write the "${p.title}" page. Purpose: ${p.purpose}\n` +
            `Return exactly these sections, in this order: ${p.sectionTypes.join(", ")}.\n` +
            (i === 0
              ? `This is the HOME page: its hero must have 3 highlight items, a primaryCta and a secondaryCta.\n`
              : "") +
            `\n${SECTION_GUIDE}\n` +
            `Fill every field the guide lists for a section type — items are the substance of the page, never leave them empty. ` +
            `Use "" or [] only for fields the guide does not list for that type. Subheadings: max 30 words.\n\n` +
            `Every CTA target must be one of these page slugs: ${plan.pages.map((x) => x.slug).join(", ")}; ` +
            `or "chat" (opens the AI assistant); or a full URL that appears in the sources. ` +
            `Do not repeat copy from other pages.`,
          PAGE_SCHEMA,
          PRO_SYSTEM,
        );
        return { slug: p.slug, title: p.title, sections: normSections(raw) };
      } catch (err) {
        // The home page is required; any other page that fails is dropped
        // so one bad call does not cost the user the whole site.
        if (i === 0) throw err;
        return { slug: p.slug, title: p.title, sections: [] };
      }
    }),
  );

  await onStage("Assembling website");
  return { ...renderSite(plan, pages), greeting: plan.chatGreeting };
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

      const dig = digest(docs);

      // Local mode: embeddings are done (chat works); hand the build off to the
      // local worker (Antigravity CLI etc.) instead of generating in the cloud.
      if (site.mode === "local") {
        const context = `# ${site.name}\n\n## Prompt\n${site.prompt}\n\n## Source material\n${dig}`;
        await ctx.runMutation(internal.sites.markAwaitingLocal, {
          siteId: args.siteId,
          context,
        });
        return;
      }

      // Custom mode: the coding pipeline runs in its own actions (it can
      // outlast this one), with a larger slice of the sources as context.
      if (site.mode === "custom") {
        await ctx.scheduler.runAfter(0, internal.customBuild.start, {
          siteId: args.siteId,
          sources: digest(docs, 6_000, 24_000),
        });
        return;
      }

      // Studio mode: spec -> review -> design -> pages, in its own actions.
      if (site.mode === "studio") {
        await ctx.scheduler.runAfter(0, internal.studioBuild.plan, {
          siteId: args.siteId,
          sources: digest(docs, 6_000, 24_000),
        });
        return;
      }

      // 3. Generate the site itself.
      await ctx.runMutation(internal.sites.setStage, {
        siteId: args.siteId,
        stage: "Generating website",
      });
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
        const out = await buildProSite(
          site,
          digest(docs, 6_000, 24_000),
          async (stage) => {
            await ctx.runMutation(internal.sites.setStage, {
              siteId: args.siteId,
              stage,
            });
          },
        );
        await ctx.runMutation(internal.sites.finish, {
          siteId: args.siteId,
          html: out.html,
          // Lets the host theme the chat widget to match the site.
          content: JSON.stringify({
            themeColor: out.accent,
            chatGreeting: out.greeting,
          }),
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
    // Over-fetch with vector search (recall), then NVIDIA reranker picks the
    // 4 actually relevant passages (precision). Falls back silently to vector
    // order if the reranker is unavailable.
    const hits = await ctx.vectorSearch("site_chunks", "by_embedding", {
      vector: qVec,
      limit: 12,
      filter: (f) => f.eq("siteId", site._id),
    });
    const vectorIds = hits.map((h) => h._id as Id<"site_chunks">);
    const vectorChunks = await ctx.runQuery(internal.sites.getChunks, {
      ids: vectorIds,
    });
    const keepIdx = await rerank(
      q,
      vectorChunks.map((c) => c.text),
      4,
    );
    const chunks = keepIdx.map((i) => vectorChunks[i]).filter(Boolean);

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
