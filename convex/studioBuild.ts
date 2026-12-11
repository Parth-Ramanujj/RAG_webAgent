// Studio mode: "AI decides, tested kits execute". The model writes a Site Spec,
// design tokens and each page's markup; our own tested kits (public/studio-kit)
// provide 3D, motion and working components. Every page is validated and
// repaired, and falls down a ladder (AI page -> repair -> simpler sections ->
// Pro renderer -> simple page) so a site always ships with no broken page.

import { v, ConvexError } from "convex/values";
import {
  internalAction,
  internalMutation,
  internalQuery,
  mutation,
  query,
} from "./_generated/server";
import type { ActionCtx, MutationCtx, QueryCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { generateJson } from "./gemini";
import { relevantExcerpts } from "./customBuild";
import { PAGE_SCHEMA, PRO_SYSTEM, SECTION_GUIDE } from "./siteBuilder";
import { composeStudioPage } from "./lib/customSite";
import {
  FRAGMENT_CSS,
  SECTION_TYPES,
  normSections,
  renderFragment,
} from "./lib/siteRender";
import { KIT_DOCS, SCENES } from "./lib/studioKit";
import {
  FONT_IDS,
  MAX_STUDIO_PAGES,
  SITE_TYPES,
  normSpec,
  presetFor,
  type DesignTokens,
  type SiteSpec,
  type SpecPage,
} from "./lib/studioDefaults";
import {
  defaultFooter,
  defaultHeader,
  fontsHref,
  normTokens,
  sanitizeCss,
  scopeCss,
  tokensToCss,
} from "./lib/studioDesign";
import { requiredUi, validatePage, type Checked } from "./lib/studioValidate";
import { checkWorkerSecret } from "./sites";

declare const process: { env: Record<string, string | undefined> };

const BATCH = 3;
const MAX_ATTEMPTS = 4; // per page; then the level-5 page
const REVIEW_MS = 60_000;
const WATCH_MS = 120_000;
const STALL_MS = 6 * 60_000; // no progress: restart the step once
const DEAD_MS = 12 * 60_000; // still no progress: finish with what exists
const MAX_FILE_CHARS = 900_000;
const BUILD_MS = 45 * 60_000;

const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));
const esc = (t: string) =>
  t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const parse = <T>(s: string | undefined, d: T): T => {
  try {
    return s ? (JSON.parse(s) as T) : d;
  } catch {
    return d;
  }
};

const SYSTEM =
  "You are an award-winning web designer and front-end engineer. You design distinctive, modern websites " +
  "that look custom-made for the brand — never a generic template. You build with a tested component kit and " +
  "write clean semantic HTML and modern CSS. Facts about a real business (prices, contact details, testimonials, " +
  "statistics) come only from the user's request or the source material — never invent them; for clearly fictional " +
  "or demo requests write fitting sample content. Never use lorem ipsum, placeholders or 'coming soon'. " +
  "Write all copy in the requested language.";

const s = { type: "string" };
const SPEC_SCHEMA = {
  type: "object",
  properties: {
    brand: {
      type: "object",
      properties: { name: s, tagline: s, pitch: s, tone: s, lang: s },
      required: ["name", "tagline", "pitch", "tone", "lang"],
    },
    industry: s,
    siteType: { type: "string", enum: [...SITE_TYPES] },
    pages: {
      type: "array",
      items: {
        type: "object",
        properties: {
          path: s,
          title: s,
          purpose: s,
          inNav: { type: "boolean" },
          sections: {
            type: "array",
            items: {
              type: "object",
              properties: { type: s, goal: s },
              required: ["type", "goal"],
            },
          },
          features: { type: "array", items: s },
        },
        required: ["path", "title", "purpose", "inNav", "sections", "features"],
      },
    },
    design: {
      type: "object",
      properties: {
        style: s,
        palette: s,
        font: { type: "string", enum: FONT_IDS },
        layout: s,
        corners: s,
        density: s,
        darkToggle: { type: "boolean" },
      },
      required: [
        "style",
        "palette",
        "font",
        "layout",
        "corners",
        "density",
        "darkToggle",
      ],
    },
    motion: {
      type: "object",
      properties: {
        level: {
          type: "string",
          enum: ["none", "subtle", "rich", "cinematic"],
        },
        heroScene: { type: "string", enum: [...SCENES] },
        scroll: s,
        transition: {
          type: "string",
          enum: ["none", "fade", "slide", "curtain"],
        },
      },
      required: ["level", "heroScene", "scroll", "transition"],
    },
    navigation: {
      type: "object",
      properties: {
        header: { type: "string", enum: ["sticky", "transparent"] },
        footerColumns: { type: "array", items: s },
        ctaLabel: s,
        ctaTarget: s,
      },
      required: ["header", "footerColumns", "ctaLabel", "ctaTarget"],
    },
    chatGreeting: s,
    contact: {
      type: "object",
      properties: { email: s, phone: s, whatsapp: s, address: s },
      required: ["email", "phone", "whatsapp", "address"],
    },
    currency: s,
  },
  required: [
    "brand",
    "industry",
    "siteType",
    "pages",
    "design",
    "motion",
    "navigation",
    "chatGreeting",
    "contact",
    "currency",
  ],
};

const hex = s;
const DESIGN_SCHEMA = {
  type: "object",
  properties: {
    colors: {
      type: "object",
      properties: {
        bg: hex,
        surface: hex,
        text: hex,
        muted: hex,
        primary: hex,
        onPrimary: hex,
        accent: hex,
        border: hex,
      },
      required: [
        "bg",
        "surface",
        "text",
        "muted",
        "primary",
        "onPrimary",
        "accent",
        "border",
      ],
    },
    font: { type: "string", enum: FONT_IDS },
    radius: { type: "number" },
    shadow: { type: "string", enum: ["none", "soft", "hard", "glow"] },
    spacing: { type: "string", enum: ["compact", "comfortable", "airy"] },
    typeScale: { type: "number" },
    gradient: { type: "array", items: hex },
    pattern: {
      type: "string",
      enum: ["none", "dots", "grid", "noise", "lines", "mesh"],
    },
    css: s,
    header: s,
    footer: s,
  },
  required: [
    "colors",
    "font",
    "radius",
    "shadow",
    "spacing",
    "typeScale",
    "gradient",
    "pattern",
    "css",
    "header",
    "footer",
  ],
};

const PAGE_OUT = {
  type: "object",
  properties: { html: s, css: s, js: s },
  required: ["html", "css", "js"],
};

const today = () => new Date().toISOString().slice(0, 10);

/* ------------------------------------------------------------ rate limit */

// Global per-minute AI call counter plus the per-build budget. Returns how many
// of `want` calls may run now; 0 means wait `waitMs` and try again.
export const takeSlots = internalMutation({
  args: { siteId: v.id("sites"), want: v.number() },
  returns: v.object({
    granted: v.number(),
    waitMs: v.number(),
    overBudget: v.boolean(),
  }),
  handler: async (ctx, args) => {
    const site = await ctx.db.get(args.siteId);
    if (!site) return { granted: 0, waitMs: 0, overBudget: true };
    const now = Date.now();
    const b = site.budget;
    if (b && (b.calls >= b.maxCalls || now > b.deadline))
      return { granted: 0, waitMs: 0, overBudget: true };
    const rpm = Math.max(1, Number(process.env.GEMINI_RPM) || 10);
    const window = Math.floor(now / 60_000);
    const row = await ctx.db
      .query("ai_rate")
      .withIndex("by_window", (q) => q.eq("window", window))
      .unique();
    const used = row?.count ?? 0;
    const granted = Math.max(0, Math.min(args.want, rpm - used));
    if (granted) {
      if (row) await ctx.db.patch(row._id, { count: used + granted });
      else {
        await ctx.db.insert("ai_rate", { window, count: granted });
        const old = await ctx.db
          .query("ai_rate")
          .withIndex("by_window", (q) => q.lt("window", window - 5))
          .take(20);
        for (const r of old) await ctx.db.delete(r._id);
      }
      await ctx.db.patch(args.siteId, {
        lastProgressAt: now,
        ...(b ? { budget: { ...b, calls: b.calls + granted } } : {}),
      });
    }
    return {
      granted,
      waitMs: granted ? 0 : (window + 1) * 60_000 - now + 500,
      overBudget: false,
    };
  },
});

// For single calls (plan, design): wait for a slot, at most ~2 minutes.
async function slot(ctx: ActionCtx, siteId: Id<"sites">): Promise<boolean> {
  for (let i = 0; i < 3; i++) {
    const r = await ctx.runMutation(internal.studioBuild.takeSlots, {
      siteId,
      want: 1,
    });
    if (r.granted) return true;
    if (r.overBudget) return false;
    await sleep(Math.min(r.waitMs, 61_000));
  }
  return false;
}

// Gemini first (a 429 means "wait"), then Groq with a smaller-output hint.
async function aiJson<T>(
  ctx: ActionCtx,
  siteId: Id<"sites">,
  prompt: string,
  schema: unknown,
  system: string,
  hint: string,
): Promise<T> {
  let last: unknown;
  for (let i = 0; i < 2; i++) {
    if (!(await slot(ctx, siteId))) throw new Error("AI budget used up");
    try {
      return await generateJson<T>(prompt, schema, system, {
        noFallback: i === 0,
        groqHint: hint,
      });
    } catch (e) {
      last = e;
      if (i === 0) await sleep(15_000);
    }
  }
  throw last instanceof Error ? last : new Error(String(last));
}

/* ------------------------------------------------------------------ plan */

export const plan = internalAction({
  args: { siteId: v.id("sites"), sources: v.string() },
  handler: async (ctx, args) => {
    const site = await ctx.runQuery(internal.sites._getSite, {
      siteId: args.siteId,
    });
    if (!site) return;
    await ctx.runMutation(internal.studioBuild.setPhase, {
      siteId: args.siteId,
      phase: "plan",
      stage: "Planning the site",
    });
    await ctx.scheduler.runAfter(WATCH_MS, internal.studioBuild.watchdog, {
      siteId: args.siteId,
      kicked: false,
    });
    let raw: unknown = {};
    let note = "";
    try {
      raw = await aiJson(
        ctx,
        args.siteId,
        `Site name: ${site.name}\nToday: ${today()}\n\nUSER REQUEST:\n${site.prompt}\n\nSOURCE MATERIAL:\n${args.sources || "(none)"}\n\n` +
          `Write the complete Site Spec for this website, like a creative director before design starts.\n` +
          `- brand: name, tagline, a 2-3 sentence pitch, tone of voice, lang (language code of the copy: follow the user's language; "gu" for Gujarati, "hi" for Hindi).\n` +
          `- siteType: the closest kind of site. industry: a few words.\n` +
          `- pages: every page this site needs. If the user gives a number of pages, plan exactly that many (max ${MAX_STUDIO_PAGES}). ` +
          `Otherwise plan what a top agency would ship for this business. First page path "index.html". ` +
          `Each page: path (lowercase file name), title (short menu label, 1-3 words, no brand name), purpose (one sentence), inNav (main menu, at most 7), ` +
          `sections (ordered, each {type, goal}: hero, features, gallery, menu, pricing, testimonials, faq, team, timeline, stats, cta, contact, products, blog, form, booking, story, process, compare...), ` +
          `features (interactive things the page needs, e.g. "cart", "booking form", "pricing toggle", "filter", "tabs", "map", "countdown", "multi-step form").\n` +
          `- design: style keywords (follow exactly any style the user names), palette direction (with hex hints), font (pick the best pairing), ` +
          `layout personality (e.g. "asymmetric editorial", "bento grid", "centered minimal"), corners, density, darkToggle (true if a dark-mode switch suits).\n` +
          `- motion: level (none/subtle/rich/cinematic — cinematic when the user asks for 3D, motion or animation), heroScene (the 3D scene for the home hero), scroll (scroll effects in words), transition between pages.\n` +
          `- navigation: header style, footerColumns (titles), ctaLabel and ctaTarget (a page path).\n` +
          `- chatGreeting: the site assistant's one-line welcome. contact: only details found in the request or sources, else "". currency: symbol used for prices.`,
        SPEC_SCHEMA,
        SYSTEM,
        "Keep it compact: at most 12 pages and 6 sections per page.",
      );
    } catch (e) {
      note = ` (AI planning failed: ${errText(e).slice(0, 120)}; using industry defaults)`;
    }
    const spec = normSpec(raw, site, args.sources);
    await ctx.runMutation(internal.studioBuild.saveSpec, {
      siteId: args.siteId,
      spec: JSON.stringify(spec),
      sources: args.sources,
      note,
    });
  },
});

export const setPhase = internalMutation({
  args: { siteId: v.id("sites"), phase: v.string(), stage: v.string() },
  handler: async (ctx, args) => {
    if (!(await ctx.db.get(args.siteId))) return;
    await ctx.db.patch(args.siteId, {
      phase: args.phase,
      stage: args.stage,
      lastProgressAt: Date.now(),
    });
  },
});

export const saveSpec = internalMutation({
  args: {
    siteId: v.id("sites"),
    spec: v.string(),
    sources: v.string(),
    note: v.string(),
  },
  handler: async (ctx, args) => {
    const site = await ctx.db.get(args.siteId);
    if (!site || site.phase !== "plan") return;
    await ctx.db.insert("site_files", {
      siteId: args.siteId,
      path: "_project.json",
      kind: "shared",
      status: "done",
      attempts: 0,
      content: JSON.stringify({ sources: args.sources }).slice(
        0,
        MAX_FILE_CHARS,
      ),
    });
    const spec = JSON.parse(args.spec) as SiteSpec;
    const now = Date.now();
    await ctx.db.patch(args.siteId, {
      spec: args.spec,
      motionLevel: spec.motion.level,
      phase: "review",
      reviewUntil: now + REVIEW_MS,
      lastProgressAt: now,
      stage: `Review the plan: ${spec.pages.length} pages${args.note}`,
    });
    await ctx.scheduler.runAfter(
      REVIEW_MS,
      internal.studioBuild.continueAfterReview,
      { siteId: args.siteId },
    );
  },
});

async function startDesign(
  ctx: MutationCtx,
  site: Doc<"sites">,
): Promise<void> {
  await ctx.db.patch(site._id, {
    phase: "design",
    stage: "Designing",
    lastProgressAt: Date.now(),
  });
  await ctx.scheduler.runAfter(0, internal.studioBuild.design, {
    siteId: site._id,
  });
}

export const continueAfterReview = internalMutation({
  args: { siteId: v.id("sites") },
  handler: async (ctx, args) => {
    const site = await ctx.db.get(args.siteId);
    if (site?.phase === "review") await startDesign(ctx, site); // "Build" may have come first
  },
});

/* -------------------------------------------------------- review (public) */

async function ownSite(
  ctx: { db: MutationCtx["db"] },
  siteId: Id<"sites">,
  ownerKey: string,
) {
  const site = await ctx.db.get(siteId);
  if (!site) return null;
  if (site.ownerKey !== ownerKey) throw new ConvexError("Not your site.");
  return site;
}

export const getSpec = query({
  args: { ownerKey: v.string(), siteId: v.id("sites") },
  handler: async (ctx, args) => {
    const site = await ctx.db.get(args.siteId);
    if (!site || site.ownerKey !== args.ownerKey || site.mode !== "studio")
      return null;
    const spec = parse<SiteSpec | null>(site.spec, null);
    const files = await ctx.db
      .query("site_files")
      .withIndex("by_site_and_path", (q) => q.eq("siteId", args.siteId))
      .take(MAX_STUDIO_PAGES + 10);
    const fallback = files.filter(
      (f) => f.kind === "page" && (f.fallbackLevel ?? 0) >= 4,
    );
    return {
      phase: site.phase ?? "",
      reviewUntil: site.reviewUntil ?? 0,
      motionLevel: site.motionLevel ?? spec?.motion.level ?? "rich",
      style: spec
        ? `${spec.design.style} · ${spec.design.layout}`.slice(0, 200)
        : "",
      siteType: spec?.siteType ?? "",
      pages: (spec?.pages ?? []).map((p) => ({
        path: p.path,
        title: p.title,
        inNav: p.inNav,
        purpose: p.purpose,
      })),
      fallbackPages: fallback.map((f) => ({
        path: f.path,
        level: f.fallbackLevel ?? 5,
      })),
    };
  },
});

export const approvePlan = mutation({
  args: {
    ownerKey: v.string(),
    siteId: v.id("sites"),
    pages: v.array(
      v.object({ path: v.string(), title: v.string(), inNav: v.boolean() }),
    ),
    motionLevel: v.union(
      v.literal("none"),
      v.literal("subtle"),
      v.literal("rich"),
      v.literal("cinematic"),
    ),
  },
  handler: async (ctx, args) => {
    const site = await ownSite(ctx, args.siteId, args.ownerKey);
    if (!site || site.phase !== "review") return false; // timer already started the build
    const spec = parse<SiteSpec | null>(site.spec, null);
    if (!spec) return false;
    const old = new Map(spec.pages.map((p) => [p.path, p]));
    const seen = new Set<string>();
    const pages: SpecPage[] = [];
    for (const p of args.pages.slice(0, MAX_STUDIO_PAGES)) {
      const stem = p.path
        .toLowerCase()
        .replace(/\.html?$/, "")
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 50);
      const path = pages.length === 0 ? "index.html" : `${stem || "page"}.html`;
      if (seen.has(path) || (pages.length && path === "index.html")) continue;
      seen.add(path);
      const title = p.title.trim().slice(0, 80) || path;
      const prev = old.get(path);
      pages.push(
        prev
          ? { ...prev, title, inNav: p.inNav }
          : {
              path,
              title,
              purpose: title,
              inNav: p.inNav,
              sections: [],
              features: [],
            },
      );
    }
    if (!pages.length) return false;
    spec.pages = pages;
    spec.motion.level = args.motionLevel;
    await ctx.db.patch(args.siteId, {
      spec: JSON.stringify(spec),
      motionLevel: args.motionLevel,
    });
    await startDesign(ctx, { ...site, spec: JSON.stringify(spec) });
    return true;
  },
});

/* ---------------------------------------------------------------- design */

export const design = internalAction({
  args: { siteId: v.id("sites") },
  handler: async (ctx, args) => {
    const site = await ctx.runQuery(internal.sites._getSite, {
      siteId: args.siteId,
    });
    if (!site || site.phase !== "design") return;
    const spec = parse<SiteSpec | null>(site.spec, null);
    if (!spec) {
      await ctx.runMutation(internal.sites.fail, {
        siteId: args.siteId,
        error: "Site plan missing.",
      });
      return;
    }
    const fallback = presetFor(
      `${spec.design.style} ${spec.industry} ${site.prompt}`,
    );
    const paths = spec.pages.map((p) => p.path);
    let raw: Record<string, unknown> = {};
    let note = "";
    try {
      raw = await aiJson(
        ctx,
        args.siteId,
        `Brand: ${spec.brand.name} — ${spec.brand.tagline}\nPitch: ${spec.brand.pitch}\nIndustry: ${spec.industry}\n` +
          `USER REQUEST (follow any style it names exactly):\n${site.prompt.slice(0, 4000)}\n\n` +
          `DESIGN DIRECTION\nstyle: ${spec.design.style}\npalette: ${spec.design.palette}\nlayout: ${spec.design.layout}\ncorners: ${spec.design.corners}\ndensity: ${spec.design.density}\nmotion: ${spec.motion.level}\n\n` +
          `Create the design system.\n` +
          `- colors: hex values. bg page background, surface cards/alt sections, text, muted (secondary text), primary (brand, buttons), onPrimary (text on primary), accent, border. Make it distinctive for this brand, readable, never generic blue unless asked.\n` +
          `- font: best pairing id. radius: px 0-32. shadow, spacing, typeScale (1.15-1.5, bigger = more dramatic headings), gradient: 3 hex colours for gradients and 3D scenes, pattern: subtle page background.\n` +
          `- css: up to 120 lines of EXTRA site-wide CSS that gives the brand its personality (hero layouts, section dividers, card variants, decorative shapes, header look). ` +
          `Use only these variables: --c-bg --c-surface --c-text --c-muted --c-primary --c-on-primary --c-accent --c-border --grad --radius --radius-sm --radius-lg --shadow --font-head --font-body --space --gap. ` +
          `Base classes already exist: container section section-alt eyebrow lead muted gradient-text btn btn-primary btn-ghost btn-lg card badge grid grid-2 grid-3 grid-4 split stack center field site-header brand nav-links menu-btn site-footer footer-grid copyright. No @import, no url() except data:image/svg+xml. Never write literal colours (hex, rgb, hsl) in css: use the variables, and color-mix(in srgb, var(--c-surface) 70%, transparent) for translucent glass, so the light/dark switch keeps everything readable.\n` +
          `- header: the site header HTML: <header class="site-header" data-ui="header" data-ui-variant="${spec.navigation.header}"><div class="container"><a class="brand" href="index.html">…</a>` +
          `<nav data-ui="nav" aria-label="Main"><button class="menu-btn" data-ui-menu-button aria-label="Menu">☰</button><div class="nav-links" data-ui-menu>links…${spec.navigation.ctaLabel ? ` + <a class="btn btn-primary" href="${spec.navigation.ctaTarget}">${spec.navigation.ctaLabel}</a>` : ""}</div></nav></div></header>. ` +
          `${spec.design.darkToggle ? 'Add <button data-ui="theme-toggle" aria-label="Dark mode"></button> in the header. ' : ""}` +
          `Menu pages: ${spec.pages
            .filter((p) => p.inNav)
            .map((p) => `${p.path} (${p.title})`)
            .join(", ")}.\n` +
          `- footer: <footer class="site-footer">… with columns ${spec.navigation.footerColumns.join(", ") || "pages, contact"}, links to pages, real contact details only (${[spec.contact.email, spec.contact.phone, spec.contact.address].filter(Boolean).join(", ") || "none given"}), and a <button data-chat>Ask our assistant</button>. ` +
          `Valid links: ${paths.join(", ")}. Copy language: ${spec.brand.lang}.`,
        DESIGN_SCHEMA,
        SYSTEM,
        "Keep css under 60 lines.",
      );
    } catch (e) {
      note = `design preset (${errText(e).slice(0, 80)})`;
    }
    const tokens: DesignTokens = normTokens(raw, fallback);
    const lang = spec.brand.lang;
    const extra = sanitizeCss(String(raw.css ?? ""), 20_000).css;
    // AI chrome is kept only if it still navigates after validation.
    const chrome = (h: unknown, def: string, needNav: boolean): string => {
      const r = validatePage({ html: String(h ?? "") }, paths);
      const links = (r.html.match(/href="[^"#]+\.html"/g) ?? []).length;
      return links >= Math.min(2, paths.length) &&
        (!needNav || /data-ui="[^"]*\bnav\b/.test(r.html))
        ? r.html
        : def;
    };
    let header = chrome(raw.header, defaultHeader(spec), paths.length > 1);
    // Stores always get a live cart in the header, whatever the AI wrote.
    const cartPage = paths.find((p) => /^(cart|basket|bag)\.html$/.test(p));
    if ((spec.siteType === "ecommerce" || cartPage) && !header.includes("data-cart-count")) {
      const btn = `<button class="btn btn-ghost" data-ui-open="zcart" aria-label="Cart">🛒 <span data-cart-count>0</span></button>`;
      header = header.includes("</nav>") ? header.replace(/<\/div>\s*<\/nav>/, `${btn}</div></nav>`) : header.replace("</header>", `${btn}</header>`);
      if (!header.includes(btn)) header = header.replace("</header>", `${btn}</header>`);
      const checkout = paths.find((p) => /^checkout/.test(p)) ?? cartPage ?? "";
      header += `<div data-ui="drawer" id="zcart" aria-label="Cart"><h3>🛒</h3><div data-ui="cart"${checkout ? ` data-ui-checkout="${checkout}"` : ""}></div></div>`;
    }
    const footer = chrome(raw.footer, defaultFooter(spec), false);
    await ctx.runMutation(internal.studioBuild.saveDesign, {
      siteId: args.siteId,
      tokens: JSON.stringify(tokens),
      css: `${tokensToCss(tokens, lang)}\n/* brand */\n${extra}`,
      header,
      footer,
      note,
    });
    await ctx.scheduler.runAfter(0, internal.studioBuild.pages, {
      siteId: args.siteId,
    });
  },
});

export const saveDesign = internalMutation({
  args: {
    siteId: v.id("sites"),
    tokens: v.string(),
    css: v.string(),
    header: v.string(),
    footer: v.string(),
    note: v.string(),
  },
  handler: async (ctx, args) => {
    const site = await ctx.db.get(args.siteId);
    if (!site || site.phase !== "design") return;
    const spec = JSON.parse(site.spec ?? "{}") as SiteSpec;
    const tokens = JSON.parse(args.tokens) as DesignTokens;
    for (const [path, content] of [
      ["styles.css", args.css],
      ["_header.html", args.header],
      ["_footer.html", args.footer],
      ["_search.json", "[]"],
    ]) {
      await ctx.db.insert("site_files", {
        siteId: args.siteId,
        path,
        kind: "shared",
        status: "done",
        attempts: 0,
        content: content.slice(0, MAX_FILE_CHARS),
      });
    }
    for (const p of spec.pages) {
      await ctx.db.insert("site_files", {
        siteId: args.siteId,
        path: p.path,
        kind: "page",
        status: "pending",
        title: p.title,
        brief: JSON.stringify(p),
        attempts: 0,
        content: "",
      });
    }
    const now = Date.now();
    await ctx.db.patch(args.siteId, {
      designTokens: args.tokens,
      content: JSON.stringify({
        themeColor: tokens.colors.primary,
        chatGreeting: spec.chatGreeting,
      }),
      phase: "pages",
      pagesTotal: spec.pages.length,
      pagesDone: 0,
      lastProgressAt: now,
      budget: {
        calls: 0,
        maxCalls: 12 + spec.pages.length * 4,
        deadline: now + BUILD_MS,
      },
      stage: `Coding pages 0/${spec.pages.length}${args.note ? ` · ${args.note}` : ""}`,
    });
  },
});

/* ----------------------------------------------------------------- pages */

const BASE_CLASSES =
  "container, section, section-alt, eyebrow, lead, muted, gradient-text, btn btn-primary, btn btn-ghost, btn-lg, card, badge, grid grid-2/grid-3/grid-4, split (2 columns), stack, center, field";

const MOTION_RULES: Record<string, string> = {
  none: "Motion level NONE: do not use data-fx at all.",
  subtle:
    "Motion level SUBTLE: only reveal, stagger and counter. No 3D scenes.",
  rich: 'Motion level RICH: the hero uses data-fx="scene"; use reveal/stagger/split on headings, counter, tilt or spotlight on cards, marquee for logos or quotes, magnetic on the main button.',
  cinematic:
    'Motion level CINEMATIC: an immersive 3D hero (data-fx="scene"), split headlines, camera-story or hscroll for one showcase section, tilt/spotlight/glow cards, marquee, magnetic buttons, counters. Make it feel like an award-winning motion site, but keep every text readable.',
};

interface Job {
  name: string;
  prompt: string;
  spec: string;
  tokens: string;
  project: string;
  pending: {
    _id: Id<"site_files">;
    path: string;
    title: string;
    brief: string;
    attempts: number;
    qaNotes?: string;
  }[];
  overBudget: boolean;
}

export const nextPages = internalQuery({
  args: { siteId: v.id("sites") },
  handler: async (ctx, args): Promise<Job | null> => {
    const site = await ctx.db.get(args.siteId);
    if (!site || site.phase !== "pages") return null;
    const project = await ctx.db
      .query("site_files")
      .withIndex("by_site_and_path", (q) =>
        q.eq("siteId", args.siteId).eq("path", "_project.json"),
      )
      .unique();
    const pending = await ctx.db
      .query("site_files")
      .withIndex("by_site_and_status", (q) =>
        q.eq("siteId", args.siteId).eq("status", "pending"),
      )
      .take(BATCH);
    const b = site.budget;
    return {
      name: site.name,
      prompt: site.prompt,
      spec: site.spec ?? "{}",
      tokens: site.designTokens ?? "{}",
      project: project?.content ?? "{}",
      pending: pending.map((p) => ({
        _id: p._id,
        path: p.path,
        title: p.title ?? p.path,
        brief: p.brief ?? "{}",
        attempts: p.attempts,
        qaNotes: p.qaNotes,
      })),
      overBudget: !!b && (b.calls >= b.maxCalls || Date.now() > b.deadline),
    };
  },
});

interface PageCtx {
  ctx: ActionCtx;
  siteId: Id<"sites">;
  job: Job;
  spec: SiteSpec;
  tokens: DesignTokens;
  sources: string;
  paths: string[];
}

function pagePrompt(
  pc: PageCtx,
  page: SpecPage,
  excerpts: string,
  sections: SpecPage["sections"],
  part: string,
): string {
  const { spec, tokens } = pc;
  const level = spec.motion.level;
  const isHome = page.path === "index.html";
  const c = tokens.colors;
  return (
    `Brand: ${spec.brand.name} — ${spec.brand.tagline}\nPitch: ${spec.brand.pitch}\nTone: ${spec.brand.tone}\nCopy language: ${spec.brand.lang}\nToday: ${today()}\n\n` +
    `USER REQUEST:\n${pc.job.prompt.slice(0, 5000)}\n\nSOURCE MATERIAL:\n${pc.sources.slice(0, 9000) || "(none)"}\n\n` +
    (excerpts
      ? `MOST RELEVANT EXCERPTS FOR THIS PAGE:\n${excerpts.slice(0, 5000)}\n\n`
      : "") +
    `DESIGN SYSTEM (styles.css is already loaded)\n- ${tokens.scheme} scheme; primary ${c.primary}, accent ${c.accent}, bg ${c.bg}, surface ${c.surface}; radius ${tokens.radius}px; style: ${spec.design.style}; layout: ${spec.design.layout}; density: ${spec.design.density}.\n` +
    `- Base classes: ${BASE_CLASSES}. Variables: --c-bg --c-surface --c-text --c-muted --c-primary --c-on-primary --c-accent --c-border --grad --radius --shadow --font-head --font-body --space --gap.\n` +
    `- The site header and footer are added automatically: do not write them.\n\n` +
    `${KIT_DOCS}\n\n${MOTION_RULES[level] ?? MOTION_RULES.rich}${isHome && level !== "none" && level !== "subtle" ? ` Home hero scene: data-fx-scene="${spec.motion.heroScene}".` : ""} Scroll feel: ${spec.motion.scroll || "smooth reveals"}.\n\n` +
    `ALL PAGES (link only to these): ${pc.paths.join(", ")}\nContact (real only): ${JSON.stringify(spec.contact)}\nCurrency: ${spec.currency}\n\n` +
    `NOW CODE THIS PAGE: ${page.path} — ${page.title}\nPurpose: ${page.purpose}\n` +
    `Sections${part}: ${sections.map((x, i) => `${i + 1}. ${x.type}${x.goal ? ` — ${x.goal}` : ""}`).join("; ") || "choose what this page needs"}\n` +
    `Features: ${page.features.join(", ") || "as needed"}\n` +
    (requiredUi(page).length ? `REQUIRED kit components on this page (live, not static mock-ups): ${requiredUi(page).map((n) => `data-ui="${n}"`).join(", ")}\n` : "") +
    `\n` +
    `Return JSON {html, css, js}.\n` +
    `- html: the page content only (it goes inside <main>): <section class="section"><div class="container">… per section. ` +
    `Write EVERY listed section in depth: a heading plus several paragraphs, or 4-8 detailed items, cards, rows or steps. ` +
    `This page needs at least ${minText(page)} characters of visible text — real, specific copy from the sources, never stubs. ` +
    `Do NOT use style="" attributes (except a CSS custom property like style="--d:2"): put all styling in css with short class names, so the output is spent on content. Use the kit's data-fx / data-ui attributes for every animation and interaction. ` +
    `No photos exist: make visuals with CSS gradients, inline SVG and emoji. No <script>, <style>, <link> or inline on* handlers.\n` +
    `- css: page-specific CSS only, using the variables and never literal colours (use color-mix with the variables for tints) (may be ""). Make the layout feel designed for this brand: varied section layouts, not the same card grid every time.\n` +
    `- js: usually "" because the kit does the work. At most ${40} lines of plain JS for something the kit cannot do; no fetch, storage, eval, alert, location/navigation or parent access, and never re-implement forms, steppers, tabs, carts or menus (the kit runs them).`
  );
}

// Visible text a page should have (the validator sends thin pages to repair).
function minText(page: SpecPage): number {
  if (/^404/.test(page.path)) return 150;
  if (page.path === "index.html") return 2500;
  if (/privacy|terms|legal|policy/.test(page.path)) return 1500;
  return Math.min(2000, 700 + page.sections.length * 250);
}

// One AI page (level 1/3), optionally in parts, then validation + one repair.
async function aiPage(
  pc: PageCtx,
  page: SpecPage,
  excerpts: string,
  simple: boolean,
): Promise<{ out: Checked; level: number }> {
  const hint = 'Smaller output: at most 4 sections, js must be "".';
  const sys = simple
    ? `${SYSTEM} Keep it simple and robust: at most 4 sections, no js.`
    : SYSTEM;
  let sections = page.sections;
  if (simple) sections = sections.slice(0, 4);
  const groups: SpecPage["sections"][] = [];
  if (!simple && sections.length > 6)
    for (let i = 0; i < sections.length; i += 3)
      groups.push(sections.slice(i, i + 3));
  else groups.push(sections);
  const parts: { html: string; css: string; js: string }[] = [];
  for (const [i, g] of groups.entries()) {
    const part =
      groups.length > 1
        ? ` (part ${i + 1} of ${groups.length}; write ONLY these sections${i ? ", no hero" : ""})`
        : "";
    parts.push(
      await aiJson(
        pc.ctx,
        pc.siteId,
        pagePrompt(pc, page, excerpts, g, part),
        PAGE_OUT,
        sys,
        hint,
      ),
    );
  }
  const merged = {
    html: parts.map((p) => p.html).join("\n"),
    css: parts.map((p) => p.css).join("\n"),
    js: simple ? "" : parts.map((p) => p.js).join("\n"),
  };
  const need = simple ? Math.round(minText(page) / 2) : minText(page);
  const must = requiredUi(page);
  let out = validatePage(merged, pc.paths, need, must);
  let level = simple ? 3 : 1;
  if (out.errors.length || out.jsErrors.length) {
    const fixed = await aiJson<{ html: string; css: string; js: string }>(
      pc.ctx,
      pc.siteId,
      `This page JSON for ${page.path} (${page.title}) has problems. Fix ALL of them and return the corrected JSON {html, css, js}; keep everything else.\n` +
        `PROBLEMS:\n- ${[...out.errors, ...out.jsErrors].join("\n- ")}\n\nValid links: ${pc.paths.join(", ")}\n\nCONTEXT (for missing content):\n${pc.sources.slice(0, 4000)}\n\nPAGE JSON:\n${JSON.stringify({ html: out.html, css: out.css, js: out.js }).slice(0, 120_000)}`,
      PAGE_OUT,
      sys,
      hint,
    );
    const again = validatePage(fixed, pc.paths, need, must);
    if (again.errors.length <= out.errors.length) {
      out = again;
      level = simple ? 3 : 2;
    }
  }
  if (out.jsErrors.length) {
    out.warnings.push(`page script dropped: ${out.jsErrors.join("; ")}`);
    out.js = "";
  }
  if (out.errors.length) throw new Error(out.errors.join("; "));
  return { out, level };
}

let proCss = "";
const PRO_VARS =
  ".zpro{--p:var(--c-primary);--bg:var(--c-bg);--bg2:var(--c-surface);--surface:var(--c-surface);--text:var(--c-text);--muted:var(--c-muted);" +
  "--line:var(--c-border);--line2:var(--c-border);--onp:var(--c-on-primary);--soft:color-mix(in srgb,var(--c-primary) 12%,transparent);" +
  "--glow:color-mix(in srgb,var(--c-primary) 20%,transparent);--font:var(--font-body);--head:var(--font-head)}";

// Level 4: one structured call rendered by the tested Pro renderer, restyled
// with this site's tokens.
// Fallback pages still get the live kit components their page needs (data-free ones only).
function liveBlock(page: SpecPage, paths: string[]): string {
  const need = requiredUi({ path: page.path, features: page.features ?? [], sections: page.sections ?? [] });
  const field = (n: string, t: string, label: string) =>
    `<label class="field">${label}<input name="${n}" type="${t}" required></label>`;
  const parts: string[] = [];
  if (need.includes("cart")) {
    const go = paths.find((x) => /^checkout/.test(x));
    parts.push(`<div data-ui="cart"${go ? ` data-ui-checkout="${go}"` : ""}></div>`);
  }
  if (need.includes("checkout"))
    parts.push(`<div data-ui="checkout"><form>${field("name", "text", "Name")}${field("email", "email", "Email")}${field("phone", "tel", "Phone")}${field("address", "text", "Address")}<button class="btn btn-primary" type="submit">Place order</button></form></div>`);
  else if (need.includes("form"))
    parts.push(`<form data-ui="form">${field("name", "text", "Name")}${field("email", "email", "Email")}<label class="field">Message<textarea name="message" required></textarea></label><button class="btn btn-primary" type="submit">Send</button></form>`);
  return parts.length ? `<section class="section"><div class="container stack" style="max-width:760px">${parts.join("")}</div></section>` : "";
}

async function proPage(pc: PageCtx, page: SpecPage): Promise<Checked> {
  const raw = await aiJson(
    pc.ctx,
    pc.siteId,
    `Brand: ${pc.spec.brand.name}\nUSER REQUEST:\n${pc.job.prompt.slice(0, 3000)}\n\nSOURCE MATERIAL:\n${pc.sources.slice(0, 6000) || "(none)"}\n\n` +
      `Write the "${page.title}" page (${page.path}). Purpose: ${page.purpose}\nUse 3-5 sections, types from: ${SECTION_TYPES.join(", ")}; start with hero.\n\n${SECTION_GUIDE}\n` +
      `Every CTA target must be one of: ${pc.paths.join(", ")}; or "chat". Copy language: ${pc.spec.brand.lang}.`,
    PAGE_SCHEMA,
    PRO_SYSTEM,
    "At most 4 sections.",
  );
  proCss ||= PRO_VARS + scopeCss(FRAGMENT_CSS, ".zpro");
  const html = `<div class="zpro">${renderFragment(normSections(raw), pc.paths)}</div>` + liveBlock(page, pc.paths);
  const out = validatePage({ html, css: proCss }, pc.paths);
  if (out.errors.length) throw new Error(out.errors.join("; "));
  return out;
}

export const pages = internalAction({
  args: { siteId: v.id("sites") },
  handler: async (ctx, args) => {
    const job: Job | null = await ctx.runQuery(internal.studioBuild.nextPages, {
      siteId: args.siteId,
    });
    if (!job) return; // deleted or no longer building
    if (!job.pending.length) {
      await ctx.runMutation(internal.studioBuild.finishStudio, {
        siteId: args.siteId,
      });
      return;
    }
    if (job.overBudget) {
      // Budget gone: simple on-brand pages for everything left, then finish.
      await ctx.runMutation(internal.studioBuild.fallbackRest, {
        siteId: args.siteId,
        reason: "AI budget used up",
      });
      await ctx.scheduler.runAfter(0, internal.studioBuild.pages, {
        siteId: args.siteId,
      });
      return;
    }
    const want = job.pending.length * 2;
    const r = await ctx.runMutation(internal.studioBuild.takeSlots, {
      siteId: args.siteId,
      want,
    });
    if (!r.granted) {
      await ctx.scheduler.runAfter(
        r.overBudget ? 0 : r.waitMs,
        internal.studioBuild.pages,
        { siteId: args.siteId },
      );
      return;
    }
    const spec = parse<SiteSpec>(job.spec, {} as SiteSpec);
    const pc: PageCtx = {
      ctx,
      siteId: args.siteId,
      job,
      spec,
      tokens: parse<DesignTokens>(job.tokens, presetFor("")),
      sources: parse<{ sources?: string }>(job.project, {}).sources ?? "",
      paths: spec.pages.map((p) => p.path),
    };
    const batch = job.pending.slice(0, Math.max(1, Math.floor(r.granted / 2)));
    const ok = await Promise.all(
      batch.map(async (f) => {
        const page = {
          ...parse<SpecPage>(f.brief, {} as SpecPage),
          path: f.path,
          title: f.title,
        };
        if (f.qaNotes)
          page.purpose = `${page.purpose ?? ""}\nFIX THESE PROBLEMS THAT VISUAL QA FOUND IN THE PREVIOUS VERSION: ${f.qaNotes}`;
        page.sections ??= [];
        page.features ??= [];
        try {
          let out: Checked;
          let level: number;
          if (f.attempts >= 3) {
            out = await proPage(pc, page);
            level = 4;
          } else {
            const excerpts = await relevantExcerpts(
              ctx,
              args.siteId,
              `${page.title}. ${page.purpose}`,
            );
            ({ out, level } = await aiPage(
              pc,
              page,
              excerpts,
              f.attempts >= 2,
            ));
          }
          await ctx.runMutation(internal.studioBuild.savePage, {
            siteId: args.siteId,
            fileId: f._id,
            content: JSON.stringify({
              html: out.html,
              css: out.css,
              js: out.js,
            }),
            level,
            notes: [...out.warnings, ...out.fixes].join("; ").slice(0, 1500),
            text: out.html
              .replace(/<[^>]+>/g, " ")
              .replace(/\s+/g, " ")
              .trim()
              .slice(0, 1500),
          });
          return true;
        } catch (e) {
          await ctx.runMutation(internal.studioBuild.pageFailed, {
            siteId: args.siteId,
            fileId: f._id,
            error: errText(e).slice(0, 500),
          });
          return false;
        }
      }),
    );
    await ctx.scheduler.runAfter(
      ok.every(Boolean) ? 0 : 15_000,
      internal.studioBuild.pages,
      { siteId: args.siteId },
    );
  },
});

async function pageDone(
  ctx: MutationCtx,
  siteId: Id<"sites">,
  fileId: Id<"site_files">,
  content: string,
  level: number,
  notes: string,
  text: string,
): Promise<void> {
  const site = await ctx.db.get(siteId);
  const file = await ctx.db.get(fileId);
  if (!site || !file || file.status === "done") return;
  await ctx.db.patch(fileId, {
    status: "done",
    content: content.slice(0, MAX_FILE_CHARS),
    fallbackLevel: level,
    validationErrors: notes || undefined,
  });
  // Site search index: one small entry per page, kept in a shared file.
  const idx = await ctx.db
    .query("site_files")
    .withIndex("by_site_and_path", (q) =>
      q.eq("siteId", siteId).eq("path", "_search.json"),
    )
    .unique();
  if (idx) {
    const list = parse<{ path: string; title: string; text: string }[]>(
      idx.content,
      [],
    ).filter((e) => e.path !== file.path);
    list.push({ path: file.path, title: file.title ?? file.path, text });
    await ctx.db.patch(idx._id, {
      content: JSON.stringify(list).slice(0, MAX_FILE_CHARS),
    });
  }
  const done = Math.min((site.pagesDone ?? 0) + 1, site.pagesTotal ?? Infinity);
  await ctx.db.patch(siteId, {
    pagesDone: done,
    lastProgressAt: Date.now(),
    stage: `Coding pages ${done}/${site.pagesTotal ?? done}`,
  });
}

export const savePage = internalMutation({
  args: {
    siteId: v.id("sites"),
    fileId: v.id("site_files"),
    content: v.string(),
    level: v.number(),
    notes: v.string(),
    text: v.string(),
  },
  handler: async (ctx, a) =>
    pageDone(ctx, a.siteId, a.fileId, a.content, a.level, a.notes, a.text),
});

function simplePage(spec: SiteSpec | null, file: Doc<"site_files">): string {
  const p = parse<Partial<SpecPage>>(file.brief, {});
  const title = esc(file.title ?? file.path);
  const html =
    `<section class="section"><div class="container stack" style="max-width:760px">` +
    `<span class="eyebrow">${esc(spec?.brand.name ?? "")}</span><h1>${title}</h1>` +
    `<p class="lead">${esc(p.purpose || spec?.brand.pitch || "")}</p>` +
    (p.sections?.length
      ? `<ul>${p.sections.map((x) => `<li>${esc(x.goal || x.type)}</li>`).join("")}</ul>`
      : "") +
    `<p><a class="btn btn-primary" href="index.html">${esc(spec?.pages[0]?.title || "Home")}</a> ` +
    `<button class="btn btn-ghost" data-chat data-q="${esc(`Tell me about ${file.title ?? ""}`)}">💬 Ask our assistant</button></p>` +
    `</div></section>` +
    liveBlock({ ...(p as SpecPage), path: file.path }, spec?.pages.map((x) => x.path) ?? []);
  return JSON.stringify({ html, css: "", js: "" });
}

export const pageFailed = internalMutation({
  args: {
    siteId: v.id("sites"),
    fileId: v.id("site_files"),
    error: v.string(),
  },
  handler: async (ctx, args) => {
    const file = await ctx.db.get(args.fileId);
    const site = await ctx.db.get(args.siteId);
    if (!file || !site || file.status === "done") return;
    const attempts = file.attempts + 1;
    await ctx.db.patch(args.fileId, { attempts, validationErrors: args.error });
    if (attempts < MAX_ATTEMPTS) return; // stays pending: next ladder level
    // A retry that fails again keeps the page it already had.
    const keep = file.content && file.fallbackLevel;
    await pageDone(
      ctx,
      args.siteId,
      args.fileId,
      keep
        ? file.content
        : simplePage(parse<SiteSpec | null>(site.spec, null), file),
      keep ? file.fallbackLevel! : 5,
      args.error,
      file.title ?? "",
    );
  },
});

async function fallbackPending(
  ctx: MutationCtx,
  site: Doc<"sites">,
  reason: string,
): Promise<void> {
  const spec = parse<SiteSpec | null>(site.spec, null);
  const rows = await ctx.db
    .query("site_files")
    .withIndex("by_site_and_status", (q) =>
      q.eq("siteId", site._id).eq("status", "pending"),
    )
    .take(MAX_STUDIO_PAGES);
  for (const f of rows) {
    const keep = f.content && f.fallbackLevel;
    await pageDone(
      ctx,
      site._id,
      f._id,
      keep ? f.content : simplePage(spec, f),
      keep ? f.fallbackLevel! : 5,
      reason,
      f.title ?? "",
    );
  }
}

export const fallbackRest = internalMutation({
  args: { siteId: v.id("sites"), reason: v.string() },
  handler: async (ctx, args) => {
    const site = await ctx.db.get(args.siteId);
    if (site) await fallbackPending(ctx, site, args.reason);
  },
});

export const finishStudio = internalMutation({
  args: { siteId: v.id("sites") },
  handler: async (ctx, args) => {
    const site = await ctx.db.get(args.siteId);
    if (!site || site.phase !== "pages") return;
    await ctx.db.patch(args.siteId, {
      status: "ready",
      stage: "Ready",
      phase: "done",
      error: undefined,
      qaStatus: site.qaStatus ?? "pending",
      lastProgressAt: Date.now(),
    });
  },
});

/* -------------------------------------------------------------- watchdog */

export const watchdog = internalMutation({
  args: { siteId: v.id("sites"), kicked: v.boolean() },
  handler: async (ctx, args): Promise<void> => {
    const site = await ctx.db.get(args.siteId);
    if (
      !site ||
      site.phase === "done" ||
      (site.status !== "processing" && site.phase !== "pages")
    )
      return;
    const again = async (kicked: boolean): Promise<void> => {
      await ctx.scheduler.runAfter(WATCH_MS, internal.studioBuild.watchdog, {
        siteId: args.siteId,
        kicked,
      });
    };
    const stall = Date.now() - (site.lastProgressAt ?? site.createdAt);
    if (site.phase === "review" || stall < STALL_MS)
      return again(false);
    if (!args.kicked) {
      // The step's action probably died: start it once more.
      if (site.phase === "design")
        await ctx.scheduler.runAfter(0, internal.studioBuild.design, {
          siteId: args.siteId,
        });
      if (site.phase === "pages")
        await ctx.scheduler.runAfter(0, internal.studioBuild.pages, {
          siteId: args.siteId,
        });
      return again(true);
    }
    if (stall < DEAD_MS) return again(true);
    if (site.phase === "pages") {
      await fallbackPending(ctx, site, "build stalled");
      await ctx.db.patch(args.siteId, {
        status: "ready",
        stage: "Ready (some pages simplified)",
        phase: "done",
        error: undefined,
      });
    } else {
      await ctx.db.patch(args.siteId, {
        status: "failed",
        stage: "Failed",
        error: `Build stalled while ${site.phase === "plan" ? "planning" : "designing"}. Please try again.`,
      });
    }
  },
});

/* ---------------------------------------------------- retry (public) */

export const retryFallbackPages = mutation({
  args: { ownerKey: v.string(), siteId: v.id("sites") },
  handler: async (ctx, args) => {
    const site = await ownSite(ctx, args.siteId, args.ownerKey);
    if (
      !site ||
      site.mode !== "studio" ||
      site.status !== "ready" ||
      site.phase !== "done"
    )
      return 0;
    const files = await ctx.db
      .query("site_files")
      .withIndex("by_site_and_path", (q) => q.eq("siteId", args.siteId))
      .take(MAX_STUDIO_PAGES + 10);
    const redo = files.filter(
      (f) => f.kind === "page" && (f.fallbackLevel ?? 0) >= 4,
    );
    // Pages keep serving their current content until the new one is saved.
    for (const f of redo)
      await ctx.db.patch(f._id, { status: "pending", attempts: 0 });
    if (!redo.length) return 0;
    const now = Date.now();
    await ctx.db.patch(args.siteId, {
      phase: "pages",
      pagesDone: Math.max(0, (site.pagesDone ?? 0) - redo.length),
      budget: {
        calls: 0,
        maxCalls: 4 + redo.length * 4,
        deadline: now + BUILD_MS,
      },
      lastProgressAt: now,
      stage: `Retrying ${redo.length} page${redo.length > 1 ? "s" : ""}`,
    });
    await ctx.scheduler.runAfter(0, internal.studioBuild.pages, {
      siteId: args.siteId,
    });
    await ctx.scheduler.runAfter(WATCH_MS, internal.studioBuild.watchdog, {
      siteId: args.siteId,
      kicked: false,
    });
    return redo.length;
  },
});

/* --------------------------------------------------------------- serving */

// One page of a studio site as a complete HTML document. Unknown paths: null.
export const getPage = query({
  args: { slug: v.string(), path: v.string() },
  handler: async (ctx, args): Promise<{ path: string; html: string } | null> => {
    const site = await ctx.db
      .query("sites")
      .withIndex("by_slug", (q) => q.eq("slug", args.slug))
      .unique();
    if (!site || site.mode !== "studio" || site.status !== "ready") return null;
    return studioPage(ctx, site, args.path);
  },
});

// Applied after all AI CSS: layout rules AI CSS often breaks on phones.
const SAFETY_CSS =
  "html,body{max-width:100%;overflow-x:clip}" +
  ".footer-grid>*,.split>*,.grid>*{min-width:0}" +
  "img,svg,video,canvas,table{max-width:100%}" +
  "@media (max-width:700px){.footer-grid,.split{grid-template-columns:1fr!important}" +
  "h1{font-size:clamp(2rem,9vw,3.2rem)!important;overflow-wrap:anywhere}h2{overflow-wrap:anywhere}}";

async function studioPage(
  ctx: { db: QueryCtx["db"] },
  site: Doc<"sites">,
  path: string,
): Promise<{ path: string; html: string } | null> {
  const file = (p: string) =>
    ctx.db
      .query("site_files")
      .withIndex("by_site_and_path", (q) =>
        q.eq("siteId", site._id).eq("path", p),
      )
      .unique();
  const page = await file(path);
  if (!page || page.kind !== "page" || !page.content) return null;
  const [css, header, footer, search] = await Promise.all(
    ["styles.css", "_header.html", "_footer.html", "_search.json"].map(
      async (p) => (await file(p))?.content ?? "",
    ),
  );
  const spec = parse<SiteSpec | null>(site.spec, null);
  const tokens = parse<DesignTokens>(site.designTokens, presetFor(""));
  const body = parse<{ html?: string; css?: string; js?: string }>(
    page.content,
    { html: page.content },
  );
  const level = site.motionLevel ?? spec?.motion.level ?? "rich";
  const lang = spec?.brand.lang ?? "en";
  return {
    path: page.path,
    html: composeStudioPage({
      name: site.name,
      lang,
      scheme: tokens.scheme,
      title: page.title ?? site.name,
      path: page.path,
      fontsHref: fontsHref(tokens.font, lang),
      css: `${css}\n${body.css ?? ""}\n${SAFETY_CSS}`,
      header,
      footer,
      js: body.js ?? "",
      body: body.html ?? "",
      fx: {
        palette: tokens.gradient,
        motion: level,
        transition: spec?.motion.transition ?? "fade",
        smooth: level === "rich" || level === "cinematic",
        cursor: level === "cinematic",
      },
      ui: {
        pages: (spec?.pages ?? []).map((p) => ({
          path: p.path,
          title: p.title,
        })),
        current: page.path,
        search: parse(search, []),
        currency: spec?.currency ?? "₹",
        lang,
        contact: spec?.contact ?? {},
      },
    }),
  };
}

/* ---------------------------------------------- visual QA (local worker) */

// The worker (scripts/site-worker.mjs, SITE_VISUAL_QA=1) checks finished
// studio sites in a real browser and reports layout problems per page.
export const claimQaJob = mutation({
  args: { secret: v.optional(v.string()) },
  handler: async (ctx, args) => {
    checkWorkerSecret(args.secret);
    const ready = await ctx.db
      .query("sites")
      .withIndex("by_mode_and_status", (q) => q.eq("mode", "studio").eq("status", "ready"))
      .order("desc")
      .take(30);
    const site = ready.find((r) => r.qaStatus === "pending" && r.phase === "done");
    if (!site) return null;
    await ctx.db.patch(site._id, { qaStatus: "running" });
    const spec = parse<SiteSpec | null>(site.spec, null);
    return { siteId: site._id, slug: site.slug, paths: (spec?.pages ?? []).map((p) => p.path) };
  },
});

export const reportQa = mutation({
  args: {
    secret: v.optional(v.string()),
    siteId: v.id("sites"),
    results: v.array(v.object({ path: v.string(), notes: v.string() })),
  },
  handler: async (ctx, args) => {
    checkWorkerSecret(args.secret);
    const site = await ctx.db.get(args.siteId);
    if (!site || site.qaStatus !== "running") return 0;
    let redo = 0;
    for (const r of args.results.slice(0, MAX_STUDIO_PAGES)) {
      if (!r.notes.trim()) continue;
      const f = await ctx.db
        .query("site_files")
        .withIndex("by_site_and_path", (q) => q.eq("siteId", args.siteId).eq("path", r.path))
        .unique();
      // Once per page: a second QA failure keeps the page as it is.
      if (!f || f.kind !== "page" || f.qaNotes) continue;
      await ctx.db.patch(f._id, { qaNotes: r.notes.slice(0, 1000), status: "pending", attempts: 0 });
      redo++;
    }
    const now = Date.now();
    await ctx.db.patch(args.siteId, {
      qaStatus: "done",
      ...(redo
        ? {
            phase: "pages",
            pagesDone: Math.max(0, (site.pagesDone ?? 0) - redo),
            budget: { calls: 0, maxCalls: 4 + redo * 4, deadline: now + BUILD_MS },
            lastProgressAt: now,
            stage: `Fixing ${redo} page${redo > 1 ? "s" : ""} after visual QA`,
          }
        : {}),
    });
    if (redo) {
      await ctx.scheduler.runAfter(0, internal.studioBuild.pages, { siteId: args.siteId });
      await ctx.scheduler.runAfter(WATCH_MS, internal.studioBuild.watchdog, { siteId: args.siteId, kicked: false });
    }
    return redo;
  },
});
