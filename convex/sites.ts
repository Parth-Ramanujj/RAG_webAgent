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

// --- Limits -----------------------------------------------------------------
const MAX_SOURCES = 5;
const MAX_TEXT_CHARS = 200_000;
const MAX_URLS = 3;
const MAX_PROMPT_CHARS = 2_000;
const MAX_NAME_CHARS = 80;
const CREATE_WINDOW_MS = 60_000;
const CREATE_PER_WINDOW = 3; // builds per owner per minute
const CHAT_WINDOW_MS = 60_000;
const CHAT_PER_WINDOW = 20; // questions per site per minute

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

function randomSlug(): string {
  const alphabet = "abcdefghijkmnopqrstuvwxyz23456789";
  let out = "";
  for (let i = 0; i < 10; i++) {
    out += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return out;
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
    mode: v.union(v.literal("template"), v.literal("html")),
    sources: v.array(sourceValidator),
  },
  handler: async (ctx, args) => {
    const name = args.name.trim().slice(0, MAX_NAME_CHARS) || "Untitled site";
    const prompt = args.prompt.trim();
    if (!prompt) throw new ConvexError("Prompt is required.");
    if (prompt.length > MAX_PROMPT_CHARS) {
      throw new ConvexError("Prompt is too long.");
    }
    if (!args.ownerKey || args.ownerKey.length < 8) {
      throw new ConvexError("Missing owner key.");
    }
    if (args.sources.length === 0) {
      throw new ConvexError("Add at least one source (text, PDF, or URL).");
    }
    if (args.sources.length > MAX_SOURCES) {
      throw new ConvexError(`Too many sources (max ${MAX_SOURCES}).`);
    }
    let textTotal = 0;
    let urlCount = 0;
    for (const s of args.sources) {
      if (s.kind === "text") textTotal += s.text.length;
      if (s.kind === "url") {
        urlCount++;
        if (!/^https?:\/\//i.test(s.url)) {
          throw new ConvexError(`URL must start with http(s): ${s.url}`);
        }
      }
    }
    if (textTotal > MAX_TEXT_CHARS) {
      throw new ConvexError("Pasted text is too large.");
    }
    if (urlCount > MAX_URLS) {
      throw new ConvexError(`Too many URLs (max ${MAX_URLS}).`);
    }

    const hits = await countOwnerBuildsWithin(
      ctx,
      args.ownerKey,
      CREATE_WINDOW_MS,
    );
    if (hits >= CREATE_PER_WINDOW) {
      throw new ConvexError("Too many builds — try again in a minute.");
    }

    // Unique slug (retry a few times).
    let slug = randomSlug();
    for (let i = 0; i < 5; i++) {
      const dup = await ctx.db
        .query("sites")
        .withIndex("by_slug", (q) => q.eq("slug", slug))
        .unique()
        .catch(() => null);
      if (!dup) break;
      slug = randomSlug();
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
      sources: args.sources,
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

export const listMine = query({
  args: { ownerKey: v.string() },
  handler: async (ctx, args) => {
    if (!args.ownerKey) return [];
    const rows = await ctx.db
      .query("sites")
      .withIndex("by_owner", (q) => q.eq("ownerKey", args.ownerKey))
      .order("desc")
      .take(50);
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
