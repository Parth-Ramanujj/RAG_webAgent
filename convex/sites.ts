import { v, ConvexError } from "convex/values";
import {
  mutation,
  query,
  internalMutation,
  internalQuery,
} from "./_generated/server";
import type { MutationCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";

// --- Limits (truncate instead of reject where practical) --------------------
const MAX_SOURCES = 25;
const MAX_TEXT_PER_SOURCE = 500_000;
const MAX_URLS = 10;
const MAX_PROMPT_CHARS = 20_000;
const MAX_NAME_CHARS = 120;
const CREATE_WINDOW_MS = 60_000;
const CREATE_PER_WINDOW = 10; // builds per owner per minute
const CHAT_WINDOW_MS = 60_000;
const CHAT_PER_WINDOW = 60; // questions per site per minute

// shortcut: anonymous ownerKey from localStorage; upgrade to real auth later.

const sourceValidator = v.union(
  v.object({ kind: v.literal("text"), name: v.string(), text: v.string() }),
  v.object({
    kind: v.literal("pdf"),
    name: v.string(),
    storageId: v.id("_storage"),
  }),
  v.object({ kind: v.literal("url"), url: v.string() }),
);

function randomSuffix(): string {
  const alphabet = "abcdefghijkmnopqrstuvwxyz23456789";
  let out = "";
  for (let i = 0; i < 5; i++) {
    out += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return out;
}

function makeSlug(name: string): string {
  const base =
    name
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40) || "site";
  return `${base}-${randomSuffix()}`;
}

async function countOwnerBuildsWithin(
  ctx: MutationCtx,
  ownerKey: string,
  windowMs: number,
): Promise<number> {
  const since = Date.now() - windowMs;
  const rows = await ctx.db
    .query("sites")
    .withIndex("by_owner", (q) => q.eq("ownerKey", ownerKey))
    .order("desc")
    .take(50);
  return rows.filter((r) => r._creationTime >= since).length;
}

async function countSiteChatHitsWithin(
  ctx: MutationCtx,
  siteId: Id<"sites">,
  windowMs: number,
): Promise<number> {
  const since = Date.now() - windowMs;
  const rows = await ctx.db
    .query("site_chat_hits")
    .withIndex("by_site", (q) => q.eq("siteId", siteId))
    .order("desc")
    .take(50);
  return rows.filter((r) => r._creationTime >= since).length;
}

// --- Client-facing ----------------------------------------------------------

export const generateUploadUrl = mutation({
  args: {},
  handler: async (ctx) => ctx.storage.generateUploadUrl(),
});

export const create = mutation({
  args: {
    ownerKey: v.string(),
    name: v.string(),
    prompt: v.string(),
    mode: v.union(
      v.literal("template"),
      v.literal("html"),
      v.literal("local"),
      v.literal("custom"),
      v.literal("studio"),
    ),
    sources: v.array(sourceValidator),
  },
  handler: async (ctx, args) => {
    const name = args.name.trim().slice(0, MAX_NAME_CHARS) || "Untitled site";
    // Truncate long inputs instead of rejecting — digest + chunking will
    // further clip what actually hits the LLM. Prompt alone (no sources) is
    // fine: build still runs, chat just answers from the prompt.
    const prompt =
      args.prompt.trim().slice(0, MAX_PROMPT_CHARS) || "Build a landing page.";
    if (!args.ownerKey || args.ownerKey.length < 8) {
      throw new ConvexError("Missing owner key.");
    }
    // Drop invalid URLs silently, clip per-source text, cap list length.
    const sources = args.sources
      .map((s) => {
        if (s.kind === "url") {
          if (!/^https?:\/\//i.test(s.url)) return null;
          return s;
        }
        if (s.kind === "text") {
          return {
            ...s,
            text: s.text.slice(0, MAX_TEXT_PER_SOURCE),
          };
        }
        return s;
      })
      .filter((s): s is NonNullable<typeof s> => s !== null)
      .slice(0, MAX_SOURCES);
    const urlCount = sources.filter((s) => s.kind === "url").length;
    const cappedSources =
      urlCount > MAX_URLS
        ? (() => {
            let kept = 0;
            return sources.filter((s) =>
              s.kind === "url" ? kept++ < MAX_URLS : true,
            );
          })()
        : sources;

    const hits = await countOwnerBuildsWithin(
      ctx,
      args.ownerKey,
      CREATE_WINDOW_MS,
    );
    if (hits >= CREATE_PER_WINDOW) {
      throw new ConvexError("Too many builds — try again in a minute.");
    }

    // Unique slug — name-based with short random suffix; retry on collision.
    let slug = makeSlug(name);
    for (let i = 0; i < 5; i++) {
      const dup = await ctx.db
        .query("sites")
        .withIndex("by_slug", (q) => q.eq("slug", slug))
        .unique()
        .catch(() => null);
      if (!dup) break;
      slug = makeSlug(name);
    }

    const siteId = await ctx.db.insert("sites", {
      slug,
      ownerKey: args.ownerKey,
      name,
      prompt,
      mode: args.mode,
      status: "processing",
      stage: "Queued",
      createdAt: Date.now(),
    });

    await ctx.scheduler.runAfter(0, internal.siteBuilder.build, {
      siteId,
      sources: cappedSources,
    });

    return { slug, siteId };
  },
});

// Public page query — only returns what the viewer should see.
export const getBySlug = query({
  args: { slug: v.string() },
  handler: async (ctx, args) => {
    const row = await ctx.db
      .query("sites")
      .withIndex("by_slug", (q) => q.eq("slug", args.slug))
      .unique();
    if (!row) return null;
    return {
      slug: row.slug,
      name: row.name,
      mode: row.mode,
      status: row.status,
      stage: row.stage,
      error: row.error,
      content: row.content,
      html: row.html,
      createdAt: row.createdAt,
    };
  },
});

// Moves every site from one browser key to another. Knowing `fromKey` is the
// proof of ownership (same as remove). Lets one person see all their sites in
// every browser: copy the key in one browser, paste it in the other.
export const claimSites = mutation({
  args: { fromKey: v.string(), toKey: v.string() },
  handler: async (ctx, args) => {
    if (args.fromKey.length < 8 || args.toKey.length < 8 || args.toKey.length > 100) {
      throw new ConvexError("Invalid site key.");
    }
    if (args.fromKey === args.toKey) return 0;
    const rows = await ctx.db
      .query("sites")
      .withIndex("by_owner", (q) => q.eq("ownerKey", args.fromKey))
      .take(200);
    for (const r of rows) await ctx.db.patch(r._id, { ownerKey: args.toKey });
    return rows.length;
  },
});

export const listMine = query({
  args: { ownerKey: v.string() },
  handler: async (ctx, args) => {
    if (!args.ownerKey) return [];
    const rows = await ctx.db
      .query("sites")
      .withIndex("by_owner", (q) => q.eq("ownerKey", args.ownerKey))
      .order("desc")
      .take(200);
    return rows.map((r) => ({
      _id: r._id,
      slug: r.slug,
      name: r.name,
      mode: r.mode,
      status: r.status,
      stage: r.stage,
      error: r.error,
      createdAt: r.createdAt,
    }));
  },
});

export const remove = mutation({
  args: { ownerKey: v.string(), siteId: v.id("sites") },
  handler: async (ctx, args) => {
    const site = await ctx.db.get(args.siteId);
    if (!site) return;
    if (site.ownerKey !== args.ownerKey) {
      throw new ConvexError("Not your site.");
    }
    await ctx.db.delete(args.siteId);
    // Kick off chunk cleanup — batched to stay within tx limits.
    await ctx.scheduler.runAfter(0, internal.sites.deleteChunksBatch, {
      siteId: args.siteId,
    });
    await ctx.scheduler.runAfter(0, internal.customBuild.deleteFilesBatch, {
      siteId: args.siteId,
    });
  },
});

// --- Internal ---------------------------------------------------------------

export const _getSite = internalQuery({
  args: { siteId: v.id("sites") },
  handler: async (ctx, args) => ctx.db.get(args.siteId),
});

export const setStage = internalMutation({
  args: { siteId: v.id("sites"), stage: v.string() },
  handler: async (ctx, args) => {
    await ctx.db.patch(args.siteId, { stage: args.stage });
  },
});

export const finish = internalMutation({
  args: {
    siteId: v.id("sites"),
    content: v.optional(v.string()),
    html: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await ctx.db.patch(args.siteId, {
      status: "ready",
      stage: "Ready",
      content: args.content,
      html: args.html,
      error: undefined,
    });
  },
});

export const fail = internalMutation({
  args: { siteId: v.id("sites"), error: v.string() },
  handler: async (ctx, args) => {
    await ctx.db.patch(args.siteId, {
      status: "failed",
      stage: "Failed",
      error: args.error.slice(0, 500),
    });
  },
});

export const saveChunks = internalMutation({
  args: {
    siteId: v.id("sites"),
    items: v.array(
      v.object({
        text: v.string(),
        source: v.string(),
        embedding: v.array(v.float64()),
      }),
    ),
  },
  handler: async (ctx, args) => {
    for (const it of args.items) {
      await ctx.db.insert("site_chunks", {
        siteId: args.siteId,
        text: it.text,
        source: it.source,
        embedding: it.embedding,
      });
    }
  },
});

export const getChunks = internalQuery({
  args: { ids: v.array(v.id("site_chunks")) },
  handler: async (ctx, args) => {
    const out: { text: string; source: string }[] = [];
    for (const id of args.ids) {
      const row = await ctx.db.get(id);
      if (row) out.push({ text: row.text, source: row.source });
    }
    return out;
  },
});

export const deleteChunksBatch = internalMutation({
  args: { siteId: v.id("sites") },
  handler: async (ctx, args) => {
    const batch = await ctx.db
      .query("site_chunks")
      .withIndex("by_site", (q) => q.eq("siteId", args.siteId))
      .take(200);
    for (const row of batch) await ctx.db.delete(row._id);
    if (batch.length === 200) {
      await ctx.scheduler.runAfter(0, internal.sites.deleteChunksBatch, {
        siteId: args.siteId,
      });
    }
  },
});

// Chat rate limit: counts hits for this site in the last window.
export const recordChatHit = internalMutation({
  args: { siteId: v.id("sites") },
  handler: async (ctx, args) => {
    const hits = await countSiteChatHitsWithin(
      ctx,
      args.siteId,
      CHAT_WINDOW_MS,
    );
    if (hits >= CHAT_PER_WINDOW) {
      throw new ConvexError("Chat rate limit — try again in a minute.");
    }
    await ctx.db.insert("site_chat_hits", { siteId: args.siteId });
  },
});

// Resolves slug → site id for the chat action.
export const resolveSlug = internalQuery({
  args: { slug: v.string() },
  handler: async (ctx, args) => {
    const row = await ctx.db
      .query("sites")
      .withIndex("by_slug", (q) => q.eq("slug", args.slug))
      .unique();
    if (!row || row.status !== "ready") return null;
    return { _id: row._id as Id<"sites">, name: row.name, prompt: row.prompt };
  },
});

// --- Local builder (Antigravity CLI etc.) job queue -------------------------
// The build action parks local-mode sites here; a worker on the user's machine
// claims them, generates the site, and submits the HTML back.

declare const process: { env: Record<string, string | undefined> };
const AWAITING = "Awaiting local builder";
const BUILDING = "Building locally";

export function checkWorkerSecret(secret: string | undefined): void {
  const expected = process.env.WORKER_SECRET;
  // If no secret configured (pure local dev), allow. If configured, require it.
  if (expected && secret !== expected) {
    throw new ConvexError("Bad worker secret.");
  }
}

export const markAwaitingLocal = internalMutation({
  args: { siteId: v.id("sites"), context: v.string() },
  handler: async (ctx, args) => {
    await ctx.db.patch(args.siteId, {
      stage: AWAITING,
      builderContext: args.context,
    });
  },
});

// Worker: atomically grab the oldest unclaimed local job.
export const claimLocalJob = mutation({
  args: { secret: v.optional(v.string()) },
  handler: async (ctx, args) => {
    checkWorkerSecret(args.secret);
    const candidates = await ctx.db
      .query("sites")
      .withIndex("by_mode_and_status", (q) =>
        q.eq("mode", "local").eq("status", "processing"),
      )
      .take(20);
    const job = candidates.find((s) => s.stage === AWAITING);
    if (!job) return null;
    await ctx.db.patch(job._id, { stage: BUILDING });
    return {
      siteId: job._id,
      slug: job.slug,
      name: job.name,
      context: job.builderContext ?? job.prompt,
    };
  },
});

export const submitLocalJob = mutation({
  args: {
    secret: v.optional(v.string()),
    siteId: v.id("sites"),
    html: v.string(),
  },
  handler: async (ctx, args) => {
    checkWorkerSecret(args.secret);
    await ctx.db.patch(args.siteId, {
      status: "ready",
      stage: "Ready",
      // A Convex document is capped at 1 MiB; a larger value fails the write.
      html: args.html.slice(0, 900_000),
      error: undefined,
    });
  },
});

export const failLocalJob = mutation({
  args: {
    secret: v.optional(v.string()),
    siteId: v.id("sites"),
    error: v.string(),
  },
  handler: async (ctx, args) => {
    checkWorkerSecret(args.secret);
    await ctx.db.patch(args.siteId, {
      status: "failed",
      stage: "Failed",
      error: args.error.slice(0, 500),
    });
  },
});
