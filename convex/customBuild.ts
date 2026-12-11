// Custom mode: the model works like a coding agent. It plans the project,
// writes the shared design (styles.css, header, footer, script.js) and then
// codes every page as its own file. Pages are built in small batches, each in
// its own action, so a 100-page site is not bound by the 10-minute action limit.

import { v } from "convex/values";
import {
  internalAction,
  internalMutation,
  internalQuery,
  query,
} from "./_generated/server";
import type { ActionCtx, MutationCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { embed, generateJson, generateText } from "./gemini";
import {
  MAX_PAGES,
  composePage,
  normCustomPlan,
  pageFragment,
  parseShell,
} from "./lib/customSite";

const BATCH = 3; // pages coded in parallel per action (free-tier rate limits)
// Tries per page. All but the last use the main model only (a rate limit
// means "wait and retry"); the last may use the fallback model.
const MAX_ATTEMPTS = 4;
const RETRY_DELAY_MS = 20_000;
const MAX_FILE_CHARS = 900_000; // a Convex document is capped at 1 MiB

const SYSTEM =
  "You are an elite front-end engineer and product designer working as an autonomous coding agent. " +
  "You build exactly what the user asks for — completely, with real working code. " +
  "Never output placeholders, TODOs, 'coming soon' or lorem ipsum. If the request is a tool, game or app, " +
  "implement it so it genuinely works in the browser. Follow the user's requested style, structure and content precisely. " +
  "Facts about a real business (prices, contact details, testimonials, statistics) must come from the user's request " +
  "or the source material — do not invent them; for clearly fictional or demo requests, write fitting sample content. " +
  "Write all copy in the language of the user's request.";

// A function so the model knows today's date (it otherwise stamps copyright
// lines with its training year).
const env = (): string =>
  `TARGET ENVIRONMENT\n` +
  `- Today's date: ${new Date().toISOString().slice(0, 10)}.\n` +
  `- A static website made of files: shared styles.css and script.js, plus one HTML file per page (index.html, pricing.html, ...). No build step: plain HTML, modern CSS and vanilla JavaScript.\n` +
  `- Link between pages with plain relative links such as <a href="pricing.html">.\n` +
  `- You may load fonts or libraries from a public https CDN (Google Fonts, cdn.jsdelivr.net) when they genuinely help.\n` +
  `- No photos are available. Build visuals with CSS (gradients, shapes), inline SVG and emoji; never reference image files that do not exist.\n` +
  `- The host adds a floating AI chat assistant automatically — do not build a chat widget. Any element with the attribute data-chat opens the assistant when clicked (optional data-q="..." pre-fills a question).\n` +
  `- Browser storage is not persistent and forms have no backend: handle state and form submits in JavaScript.`;

const str = { type: "string" };
const PLAN_SCHEMA = {
  type: "object",
  properties: {
    designBrief: str,
    themeColor: str,
    lang: str,
    chatGreeting: str,
    pages: {
      type: "array",
      items: {
        type: "object",
        properties: {
          path: str,
          title: str,
          inNav: { type: "boolean" },
          brief: str,
        },
        required: ["path", "title", "inNav", "brief"],
      },
    },
  },
  required: ["designBrief", "themeColor", "lang", "chatGreeting", "pages"],
};

// Shared project context, stored once as a file and read by every page batch.
interface Project {
  designBrief: string;
  lang: string;
  sources: string;
  pages: { path: string; title: string }[];
}

const errText = (err: unknown): string =>
  err instanceof Error ? err.message : String(err);

// ---------- actions ----------

export const start = internalAction({
  args: { siteId: v.id("sites"), sources: v.string() },
  handler: async (ctx, args) => {
    try {
      const site = await ctx.runQuery(internal.sites._getSite, {
        siteId: args.siteId,
      });
      if (!site) return;
      const stage = (text: string) =>
        ctx.runMutation(internal.sites.setStage, {
          siteId: args.siteId,
          stage: text,
        });
      const request =
        `Project name: ${site.name}\n\nUSER REQUEST:\n${site.prompt}\n\n` +
        `SOURCE MATERIAL:\n${args.sources || "(none provided)"}`;

      await stage("Planning project");
      const plan = normCustomPlan(
        await generateJson(
          `${request}\n\n${env()}\n\n` +
            `Plan this project the way a senior engineer would before coding.\n` +
            `- pages: every page needed to fully deliver the request. Build exactly as many pages as the user asks for (up to ${MAX_PAGES}). ` +
            `If they give no number, choose what a professional would ship: one page for a tool, game or landing page; more for a full site. Never pad and never cut the request short.\n` +
            `  - path: lowercase file name like "pricing.html". The first page must be "index.html".\n` +
            `  - title: the page title. inNav: true only for the (at most 7) pages in the main navigation.\n` +
            `  - brief: a precise build spec for that page — its sections, content, features, interactive behaviour, and which other pages it links to. ` +
            `Every page is coded separately from its brief alone, so make it complete and specific.\n` +
            `- designBrief: detailed art direction that keeps every page consistent — mood, colour palette (hex values), typography, layout, components, motion. Follow any style the user asked for exactly.\n` +
            `- themeColor: the main brand colour (hex). lang: language code of the copy. chatGreeting: the assistant's one-line welcome.`,
          PLAN_SCHEMA,
          SYSTEM,
        ),
      );

      await stage(`Designing (${plan.pages.length} pages planned)`);
      const pageList = plan.pages
        .map(
          (p) =>
            `- ${p.path} — ${p.title}${p.inNav ? " [main nav]" : ""}: ${p.brief.slice(0, 220)}`,
        )
        .join("\n");
      // Gemini rate limits are per minute: wait and retry on Gemini before Groq.
      const shellTry = (noFallback: boolean) =>
        generateText(
          [
            {
              text:
                `${request}\n\n${env()}\n\nART DIRECTION\n${plan.designBrief}\n\nPAGES\n${pageList}\n\n` +
                `Write the shared files of this project. Output exactly four parts, each introduced by its marker line, and nothing else — no commentary, no markdown fences.\n\n` +
                `=== styles.css ===\n` +
                `A complete, production-quality stylesheet: design tokens as CSS custom properties, reset, typography, layout helpers, and every reusable component the pages need ` +
                `(header and navigation with a mobile menu, footer, buttons, cards, grids, sections, hero, forms, tables, badges and anything specific to this project). Fully responsive. ` +
                `The current page's nav link automatically gets the class "active" — style it. Every page will be coded using the classes defined here, so be thorough and name classes clearly.\n\n` +
                `=== header.html ===\n` +
                `The site header markup: brand plus navigation to the main-nav pages, with a mobile menu button. For a single-screen app or game it may be minimal or empty.\n\n` +
                `=== footer.html ===\n` +
                `The site footer markup (may be empty for a single-screen app).\n\n` +
                `=== script.js ===\n` +
                `Site-wide behaviour ONLY: the mobile menu toggle and small global enhancements. It runs on every page, so check that elements exist before using them. ` +
                `Do NOT implement page-specific features here (quizzes, forms, calculators, games, filters) — each page ships its own script for those.`,
            },
          ],
          {
            systemInstruction: SYSTEM,
            temperature: 0.6,
            maxOutputTokens: 32768,
            noFallback,
          },
        );
      let shellRaw = "";
      for (let i = 0; i < 3; i++) {
        try {
          shellRaw = await shellTry(i < 2);
          break;
        } catch (e) {
          if (i === 2) throw e;
          await stage(`Designing — AI busy, retrying (${i + 2}/3)`);
          await new Promise((r) => setTimeout(r, RETRY_DELAY_MS));
        }
      }
      const shell = parseShell(shellRaw);

      const project: Project = {
        designBrief: plan.designBrief,
        lang: plan.lang,
        sources: args.sources,
        pages: plan.pages.map((p) => ({ path: p.path, title: p.title })),
      };
      await ctx.runMutation(internal.customBuild.savePlan, {
        siteId: args.siteId,
        chat: JSON.stringify({
          themeColor: plan.themeColor,
          chatGreeting: plan.chatGreeting,
        }),
        shared: [
          { path: "styles.css", content: shell.css },
          { path: "script.js", content: shell.js },
          { path: "_header.html", content: shell.header },
          { path: "_footer.html", content: shell.footer },
          { path: "_project.json", content: JSON.stringify(project) },
        ],
        pages: plan.pages.map((p) => ({
          path: p.path,
          title: p.title,
          brief: p.brief,
        })),
      });
      await ctx.scheduler.runAfter(0, internal.customBuild.pages, {
        siteId: args.siteId,
      });
    } catch (err) {
      await ctx.runMutation(internal.sites.fail, {
        siteId: args.siteId,
        error: errText(err),
      });
    }
  },
});

// Source excerpts most relevant to one page, from the site's knowledge base.
export async function relevantExcerpts(
  ctx: ActionCtx,
  siteId: Id<"sites">,
  topic: string,
): Promise<string> {
  try {
    const [vector] = await embed([topic.slice(0, 2000)], "RETRIEVAL_QUERY");
    const hits = await ctx.vectorSearch("site_chunks", "by_embedding", {
      vector,
      limit: 6,
      filter: (f) => f.eq("siteId", siteId),
    });
    const chunks = await ctx.runQuery(internal.sites.getChunks, {
      ids: hits.map((h) => h._id),
    });
    return chunks.map((c) => `(${c.source})\n${c.text}`).join("\n\n");
  } catch {
    return ""; // retrieval is a bonus; the page still gets the source digest
  }
}

export const pages = internalAction({
  args: { siteId: v.id("sites") },
  handler: async (ctx, args) => {
    try {
      const job = await ctx.runQuery(internal.customBuild.nextPages, {
        siteId: args.siteId,
      });
      if (!job) return; // site was deleted mid-build
      if (!job.pending.length) {
        await ctx.runMutation(internal.sites.finish, {
          siteId: args.siteId,
          content: job.chat,
        });
        return;
      }
      const project = JSON.parse(job.project || "{}") as Partial<Project>;
      const siteMap = (project.pages ?? [])
        .map((p) => `- ${p.path} — ${p.title}`)
        .join("\n");

      const ok = await Promise.all(
        job.pending.map(async (page) => {
          try {
            const excerpts = await relevantExcerpts(
              ctx,
              args.siteId,
              `${page.title}. ${page.brief}`,
            );
            const raw = await generateText(
              [
                {
                  text:
                    `Project name: ${job.name}\n\nUSER REQUEST:\n${job.prompt}\n\n` +
                    `SOURCE MATERIAL:\n${(project.sources ?? "").slice(0, 10_000) || "(none provided)"}\n\n` +
                    (excerpts
                      ? `MOST RELEVANT SOURCE EXCERPTS FOR THIS PAGE:\n${excerpts}\n\n`
                      : "") +
                    `${env()}\n\nART DIRECTION\n${project.designBrief ?? ""}\n\n` +
                    `SHARED styles.css — already loaded on every page. Use these classes; do not redefine them:\n${job.css.slice(0, 40_000)}\n\n` +
                    `SITE HEADER — already on every page, shown for reference only:\n${job.header.slice(0, 4_000)}\n\n` +
                    `SHARED script.js — already loaded on every page. Do not re-implement what it does and do not reuse the element ids it targets:\n${job.js.slice(0, 8_000) || "(empty)"}\n\n` +
                    `ALL PAGES OF THE PROJECT\n${siteMap}\n\n` +
                    `NOW CODE THIS PAGE: ${page.path} — ${page.title}\nSPEC: ${page.brief || "Build what the user request needs for this page."}\n\n` +
                    `Output ONLY the HTML that goes inside <main> for this page: no <html>, <head>, <body>, site header or footer, no commentary, no markdown fences. ` +
                    `You may add one <style> block for page-specific styles and one <script> block that implements ALL of this page's own behaviour. ` +
                    `Build the page completely and in depth: real content, every section and feature in the spec, fully working interactions. ` +
                    `Link to other pages using their file names from the list above.`,
                },
              ],
              {
                systemInstruction: SYSTEM,
                temperature: 0.6,
                maxOutputTokens: 32768,
                noFallback: page.attempts < MAX_ATTEMPTS - 1,
              },
            );
            const content = pageFragment(raw);
            if (content.length < 40) throw new Error("empty page");
            await ctx.runMutation(internal.customBuild.savePage, {
              siteId: args.siteId,
              fileId: page._id,
              content,
            });
            return true;
          } catch {
            await ctx.runMutation(internal.customBuild.pageFailed, {
              siteId: args.siteId,
              fileId: page._id,
            });
            return false;
          }
        }),
      );
      // Failures are usually rate limits: wait before the next batch.
      await ctx.scheduler.runAfter(
        ok.every(Boolean) ? 0 : RETRY_DELAY_MS,
        internal.customBuild.pages,
        { siteId: args.siteId },
      );
    } catch (err) {
      await ctx.runMutation(internal.sites.fail, {
        siteId: args.siteId,
        error: errText(err),
      });
    }
  },
});

// ---------- storage ----------

export const savePlan = internalMutation({
  args: {
    siteId: v.id("sites"),
    chat: v.string(),
    shared: v.array(v.object({ path: v.string(), content: v.string() })),
    pages: v.array(
      v.object({ path: v.string(), title: v.string(), brief: v.string() }),
    ),
  },
  handler: async (ctx, args) => {
    if (!(await ctx.db.get(args.siteId))) return;
    for (const f of args.shared) {
      await ctx.db.insert("site_files", {
        siteId: args.siteId,
        path: f.path,
        kind: "shared",
        status: "done",
        attempts: 0,
        content: f.content.slice(0, MAX_FILE_CHARS),
      });
    }
    for (const p of args.pages) {
      await ctx.db.insert("site_files", {
        siteId: args.siteId,
        path: p.path,
        kind: "page",
        status: "pending",
        title: p.title,
        brief: p.brief,
        attempts: 0,
        content: "",
      });
    }
    await ctx.db.patch(args.siteId, {
      content: args.chat,
      pagesTotal: args.pages.length,
      pagesDone: 0,
      stage: `Coding pages 0/${args.pages.length}`,
    });
  },
});

export const nextPages = internalQuery({
  args: { siteId: v.id("sites") },
  handler: async (ctx, args) => {
    const site = await ctx.db.get(args.siteId);
    if (!site) return null;
    const shared = async (path: string): Promise<string> => {
      const row = await ctx.db
        .query("site_files")
        .withIndex("by_site_and_path", (q) =>
          q.eq("siteId", args.siteId).eq("path", path),
        )
        .unique();
      return row?.content ?? "";
    };
    const pending = await ctx.db
      .query("site_files")
      .withIndex("by_site_and_status", (q) =>
        q.eq("siteId", args.siteId).eq("status", "pending"),
      )
      .take(BATCH);
    return {
      name: site.name,
      prompt: site.prompt,
      chat: site.content,
      css: await shared("styles.css"),
      header: await shared("_header.html"),
      js: await shared("script.js"),
      project: await shared("_project.json"),
      pending: pending.map((p) => ({
        _id: p._id,
        path: p.path,
        title: p.title ?? p.path,
        brief: p.brief ?? "",
        attempts: p.attempts,
      })),
    };
  },
});

async function pageDone(
  ctx: MutationCtx,
  siteId: Id<"sites">,
  fileId: Id<"site_files">,
  content: string,
): Promise<void> {
  const site = await ctx.db.get(siteId);
  const file = await ctx.db.get(fileId);
  if (!site || !file || file.status === "done") return;
  await ctx.db.patch(fileId, {
    status: "done",
    content: content.slice(0, MAX_FILE_CHARS),
  });
  const done = (site.pagesDone ?? 0) + 1;
  await ctx.db.patch(siteId, {
    pagesDone: done,
    stage: `Coding pages ${done}/${site.pagesTotal ?? done}`,
  });
}

export const savePage = internalMutation({
  args: {
    siteId: v.id("sites"),
    fileId: v.id("site_files"),
    content: v.string(),
  },
  handler: async (ctx, args) => {
    await pageDone(ctx, args.siteId, args.fileId, args.content);
  },
});

export const pageFailed = internalMutation({
  args: { siteId: v.id("sites"), fileId: v.id("site_files") },
  handler: async (ctx, args) => {
    const file = await ctx.db.get(args.fileId);
    if (!file || file.status === "done") return;
    const attempts = file.attempts + 1;
    if (attempts < MAX_ATTEMPTS) {
      await ctx.db.patch(args.fileId, { attempts }); // stays pending: retried
      return;
    }
    // Out of retries: ship a simple page from the plan so no link is dead
    // and one stubborn page cannot block the rest of the site.
    const text = (t: string): string =>
      t.replace(/&/g, "&amp;").replace(/</g, "&lt;");
    await ctx.db.patch(args.fileId, { attempts });
    await pageDone(
      ctx,
      args.siteId,
      args.fileId,
      `<section><h1>${text(file.title ?? file.path)}</h1><p>${text(file.brief ?? "")}</p></section>`,
    );
  },
});

export const deleteFilesBatch = internalMutation({
  args: { siteId: v.id("sites") },
  handler: async (ctx, args) => {
    const batch = await ctx.db
      .query("site_files")
      .withIndex("by_site_and_path", (q) => q.eq("siteId", args.siteId))
      .take(40);
    for (const row of batch) await ctx.db.delete(row._id);
    if (batch.length === 40) {
      await ctx.scheduler.runAfter(0, internal.customBuild.deleteFilesBatch, {
        siteId: args.siteId,
      });
    }
  },
});

// ---------- serving ----------

// One page of a custom site as a complete HTML document (shared CSS/JS,
// header and footer inlined). Unknown paths return null.
export const getPage = query({
  args: { slug: v.string(), path: v.string() },
  handler: async (ctx, args) => {
    const site = await ctx.db
      .query("sites")
      .withIndex("by_slug", (q) => q.eq("slug", args.slug))
      .unique();
    if (!site || site.mode !== "custom" || site.status !== "ready") return null;
    const file = (path: string) =>
      ctx.db
        .query("site_files")
        .withIndex("by_site_and_path", (q) =>
          q.eq("siteId", site._id).eq("path", path),
        )
        .unique();
    const page = await file(args.path);
    if (!page || page.kind !== "page") return null;
    const [css, js, header, footer, project] = await Promise.all(
      [
        "styles.css",
        "script.js",
        "_header.html",
        "_footer.html",
        "_project.json",
      ].map(async (p) => (await file(p))?.content ?? ""),
    );
    let lang = "en";
    try {
      lang = (JSON.parse(project) as Partial<Project>).lang || "en";
    } catch {
      /* keep default */
    }
    return {
      path: page.path,
      html: composePage({
        name: site.name,
        lang,
        title: page.title ?? site.name,
        path: page.path,
        css,
        header,
        footer,
        js,
        body: page.content,
      }),
    };
  },
});
