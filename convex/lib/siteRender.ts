// Deterministic renderer: AI-written site spec (JSON) -> one self-contained,
// multi-page HTML document. The model supplies content and structure; the
// design system lives here, so the output is never broken or half-styled HTML.
// Pure module (no Convex imports). Everything from the model is coerced and
// escaped — it is untrusted input.

export const SECTION_TYPES = [
  "hero",
  "features",
  "steps",
  "stats",
  "pricing",
  "testimonials",
  "faq",
  "content",
  "cta",
  "contact",
] as const;

export interface Cta {
  label: string;
  target: string; // page slug | "chat" | https:/mailto:/tel: URL
}
export interface Item {
  icon: string;
  title: string;
  text: string;
  meta: string;
  points: string[];
  highlight: boolean;
}
export interface Section {
  type: string;
  eyebrow: string;
  heading: string;
  subheading: string;
  body: string;
  items: Item[];
  primaryCta?: Cta;
  secondaryCta?: Cta;
}
export interface PlanPage {
  slug: string;
  title: string;
  purpose: string;
  sectionTypes: string[];
}
export interface Plan {
  name: string;
  tagline: string;
  lang: string;
  primary: string;
  mode: "dark" | "light";
  font: "sans" | "geometric" | "serif";
  navCta?: Cta;
  askLabel: string;
  chatGreeting: string;
  footerNote: string;
  contact: { email: string; phone: string; address: string };
  pages: PlanPage[];
}
export interface SitePage {
  slug: string;
  title: string;
  sections: Section[];
}

// ---------- coercion (model output is untrusted) ----------

const s = (v: unknown, max = 600): string =>
  typeof v === "string"
    ? v.trim().slice(0, max)
    : typeof v === "number"
      ? String(v)
      : "";
const list = (v: unknown, max: number): unknown[] =>
  Array.isArray(v) ? v.slice(0, max) : [];
const obj = (v: unknown): Record<string, unknown> =>
  v && typeof v === "object" ? (v as Record<string, unknown>) : {};
const LIST_TYPES = [
  "features",
  "steps",
  "stats",
  "pricing",
  "testimonials",
  "faq",
];
const isType = (t: string): boolean =>
  (SECTION_TYPES as readonly string[]).includes(t);
const slugify = (v: string): string =>
  v
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 30);

function normCta(v: unknown): Cta | undefined {
  const o = obj(v);
  const label = s(o.label, 40);
  return label ? { label, target: s(o.target, 300) || "chat" } : undefined;
}

export function normSections(raw: unknown): Section[] {
  return list(obj(raw).sections, 10)
    .map((x) => {
      const o = obj(x);
      const items = list(o.items, 12)
        .map((y) => {
          const i = obj(y);
          return {
            icon: s(i.icon, 8),
            title: s(i.title, 120),
            text: s(i.text, 500),
            meta: s(i.meta, 60),
            points: list(i.points, 8)
              .map((p) => s(p, 140))
              .filter(Boolean),
            highlight: i.highlight === true,
          };
        })
        .filter((i) => i.title || i.text);
      const type = s(o.type, 20).toLowerCase();
      return {
        type: isType(type) ? type : items.length ? "features" : "content",
        eyebrow: s(o.eyebrow, 50),
        heading: s(o.heading, 160),
        subheading: s(o.subheading, 500),
        body: s(o.body, 3000),
        items,
        primaryCta: normCta(o.primaryCta),
        secondaryCta: normCta(o.secondaryCta),
      };
    })
    .filter((x) =>
      // A list-type section with no items would render as a bare heading.
      LIST_TYPES.includes(x.type)
        ? x.items.length > 0
        : x.heading || x.body || x.items.length || x.type === "contact",
    );
}

export function normPlan(raw: unknown, name: string): Plan {
  const o = obj(raw);
  const c = obj(o.contact);
  const seen = new Set<string>(["chat"]); // "chat" is a reserved CTA target
  const pages: PlanPage[] = [];
  for (const x of list(o.pages, 5)) {
    const p = obj(x);
    const title = s(p.title, 24) || (pages.length ? "Page" : "Home");
    let slug = pages.length
      ? slugify(s(p.slug, 30) || title) || `page-${pages.length + 1}`
      : "home";
    if (seen.has(slug)) slug = `${slug}-${pages.length + 1}`;
    seen.add(slug);
    const types = list(p.sections, 8)
      .map((t) => s(t, 20).toLowerCase())
      .filter(isType);
    pages.push({
      slug,
      title,
      purpose: s(p.purpose, 300),
      sectionTypes: types.length ? types : ["hero", "content", "cta"],
    });
  }
  if (!pages.length) {
    pages.push({
      slug: "home",
      title: "Home",
      purpose: "",
      sectionTypes: ["hero", "features", "faq", "cta"],
    });
  }
  const hex = s(o.primary, 9);
  const font = s(o.font, 12);
  return {
    name: s(name, 120) || "Website",
    tagline: s(o.tagline, 160),
    lang: /^[a-z]{2,3}(-[A-Za-z]{2,4})?$/.test(s(o.lang, 10))
      ? s(o.lang, 10)
      : "en",
    primary: /^#[0-9a-f]{6}$/i.test(hex) ? hex : "#22c55e",
    mode: s(o.mode, 8) === "light" ? "light" : "dark",
    font: font === "serif" || font === "geometric" ? font : "sans",
    navCta: normCta(o.navCta),
    askLabel: s(o.askLabel, 40) || "Ask our AI assistant",
    chatGreeting: s(o.chatGreeting, 240),
    footerNote: s(o.footerNote, 160),
    contact: {
      email: s(c.email, 120),
      phone: s(c.phone, 40),
      address: s(c.address, 200),
    },
    pages,
  };
}

// ---------- theme ----------

function hexToHsl(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  const r = (n >> 16) / 255;
  const g = ((n >> 8) & 255) / 255;
  const b = (n & 255) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  let h = 0;
  if (d) {
    h =
      max === r
        ? ((g - b) / d) % 6
        : max === g
          ? (b - r) / d + 2
          : (r - g) / d + 4;
    h = (h * 60 + 360) % 360;
  }
  const sat = d ? d / (1 - Math.abs(2 * l - 1)) : 0;
  return [Math.round(h), Math.round(sat * 100), Math.round(l * 100)];
}

// Rough luminance of an hsl colour, to pick black or white text on top of it.
function lum(h: number, sat: number, l: number): number {
  const a = (sat / 100) * Math.min(l / 100, 1 - l / 100);
  const f = (n: number): number => {
    const k = (n + h / 30) % 12;
    return l / 100 - a * Math.max(-1, Math.min(k - 3, Math.min(9 - k, 1)));
  };
  return 0.2126 * f(0) + 0.7152 * f(8) + 0.0722 * f(4);
}

const clamp = (v: number, lo: number, hi: number): number =>
  Math.max(lo, Math.min(hi, v));

function themeOf(
  primary: string,
  mode: "dark" | "light",
): { vars: string; accent: string } {
  const [h, s0, l0] = hexToHsl(primary);
  const grey = s0 < 10;
  const sat = grey ? s0 : clamp(s0, 55, 90);
  // Keep the brand colour readable on the chosen background.
  const l = mode === "dark" ? clamp(l0, 52, 66) : clamp(l0, 40, 54);
  const bs = grey ? 0 : 22;
  const p = `hsl(${h} ${sat}% ${l}%)`;
  const base =
    mode === "dark"
      ? `--bg:hsl(${h} ${bs}% 5%);--bg2:hsl(${h} ${bs}% 7.5%);--surface:hsl(${h} ${bs}% 10%);--text:#eef1f6;--muted:#9aa4b5;--line:rgba(255,255,255,.08);--line2:rgba(255,255,255,.18);--shadow:0 24px 60px -24px rgba(0,0,0,.75);`
      : `--bg:#ffffff;--bg2:hsl(${h} ${grey ? 0 : 40}% 97%);--surface:#ffffff;--text:#0f172a;--muted:#566178;--line:rgba(15,23,42,.09);--line2:rgba(15,23,42,.2);--shadow:0 24px 60px -28px rgba(15,23,42,.28);`;
  return {
    accent: p,
    vars:
      base +
      `--p:${p};--grad:linear-gradient(135deg,${p},hsl(${(h + 38) % 360} ${sat}% ${l}%));` +
      `--onp:${lum(h, sat, l) > 0.5 ? "#0b0d12" : "#ffffff"};` +
      `--soft:hsl(${h} ${sat}% ${l}% / .12);--glow:hsl(${h} ${sat}% ${l}% / .2);`,
  };
}

const FONTS = {
  sans: {
    q: "family=Inter:wght@400;500;600;700;800",
    body: "Inter",
    head: "Inter",
  },
  geometric: {
    q: "family=Plus+Jakarta+Sans:wght@400;500;600;700;800",
    body: "'Plus Jakarta Sans'",
    head: "'Plus Jakarta Sans'",
  },
  serif: {
    q: "family=Fraunces:opsz,wght@9..144,600;9..144,700&family=Inter:wght@400;500;600",
    body: "Inter",
    head: "Fraunces",
  },
};

// ---------- html helpers ----------

const esc = (t: string): string =>
  t
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

// Headings may mark key words with *asterisks* -> gradient emphasis.
const em = (t: string): string =>
  esc(t)
    .replace(/\*([^*]+)\*/g, "<em>$1</em>")
    .replace(/\*/g, "");

const paras = (t: string): string =>
  t
    .split(/\n+/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => `<p>${esc(p)}</p>`)
    .join("");

interface Ctx {
  plan: Plan;
  slugs: Set<string>;
}

function link(c: Cta | undefined, cls: string, ctx: Ctx, q = ""): string {
  if (!c) return "";
  const t = c.target.trim();
  const label = esc(c.label);
  if (ctx.slugs.has(t)) {
    return `<a href="#" class="${cls}" data-nav="${esc(t)}">${label}</a>`;
  }
  // Only safe URL schemes become real links; anything else opens the chatbot.
  if (/^(https?:\/\/|mailto:|tel:)/i.test(t)) {
    return `<a class="${cls}" href="${esc(t)}" target="_blank" rel="noopener noreferrer">${label}</a>`;
  }
  return `<a href="#" class="${cls}" data-chat data-q="${esc(q)}">${label}</a>`;
}

const acts = (sec: Section, ctx: Ctx, fallback?: Cta): string => {
  const a = link(sec.primaryCta ?? fallback, "btn p", ctx);
  const b = link(sec.secondaryCta, "btn g", ctx);
  return a || b ? `<div class="acts">${a}${b}</div>` : "";
};

const head = (sec: Section): string =>
  sec.eyebrow || sec.heading || sec.subheading
    ? `<div class="head rv">${sec.eyebrow ? `<span class="eyebrow">${esc(sec.eyebrow)}</span>` : ""}${sec.heading ? `<h2>${em(sec.heading)}</h2>` : ""}${sec.subheading ? `<p class="lead">${esc(sec.subheading)}</p>` : ""}</div>`
    : "";

const tile = (i: Item): string =>
  `<span class="tile">${esc(i.icon || "✦")}</span>`;

const rows = (items: Item[], tick: boolean): string =>
  items
    .map(
      (i) =>
        `<div class="row">${tick ? '<span class="tile tk">✓</span>' : tile(i)}<div>${i.title ? `<b>${esc(i.title)}</b>` : ""}${i.text ? `<p>${esc(i.text)}</p>` : ""}</div></div>`,
    )
    .join("");

function renderSection(sec: Section, ctx: Ctx, alt: boolean): string {
  const { plan } = ctx;
  const wrap = (inner: string, cls = ""): string =>
    `<section class="${cls}${alt ? " alt" : ""}"><div class="wrap">${inner}</div></section>`;
  const eyebrow = sec.eyebrow
    ? `<span class="eyebrow">${esc(sec.eyebrow)}</span>`
    : "";

  switch (sec.type) {
    case "hero": {
      const copy = `${eyebrow}<h1>${em(sec.heading)}</h1>${sec.subheading ? `<p class="lead">${esc(sec.subheading)}</p>` : ""}${acts(sec, ctx, plan.navCta)}`;
      return sec.items.length >= 2
        ? `<section class="hero"><div class="wrap split"><div class="rv">${copy}</div><div class="panel rv">${rows(sec.items.slice(0, 4), false)}</div></div></section>`
        : `<section class="hero center"><div class="wrap rv">${copy}</div></section>`;
    }
    case "features":
      return wrap(
        `${head(sec)}<div class="grid">${sec.items.map((i) => `<div class="card rv">${tile(i)}<h3>${esc(i.title)}</h3><p>${esc(i.text)}</p></div>`).join("")}</div>${acts(sec, ctx) && `<div class="mid">${acts(sec, ctx)}</div>`}`,
      );
    case "steps":
      return wrap(
        `${head(sec)}<div class="grid">${sec.items.map((i, n) => `<div class="card step rv"><span class="num">${n + 1}</span><h3>${esc(i.title)}</h3><p>${esc(i.text)}</p></div>`).join("")}</div>`,
      );
    case "stats":
      return wrap(
        `${head(sec)}<div class="stats">${sec.items.map((i) => `<div class="stat rv"><b>${esc(i.title)}</b><span>${esc(i.text)}</span></div>`).join("")}</div>`,
      );
    case "pricing":
      return wrap(
        `${head(sec)}<div class="grid">${sec.items
          .map(
            (i) =>
              `<div class="card plan rv${i.highlight ? " hot" : ""}"><h3>${esc(i.title)}</h3>${i.meta ? `<div class="price">${esc(i.meta)}</div>` : ""}${i.text ? `<p>${esc(i.text)}</p>` : ""}${i.points.length ? `<ul class="ticks">${i.points.map((p) => `<li>${esc(p)}</li>`).join("")}</ul>` : ""}${link(sec.primaryCta, i.highlight ? "btn p" : "btn g", ctx, i.title)}</div>`,
          )
          .join("")}</div>`,
      );
    case "testimonials":
      return wrap(
        `${head(sec)}<div class="grid">${sec.items
          .map(
            (i) =>
              `<figure class="card quote rv"><blockquote>${esc(i.text)}</blockquote><figcaption><span class="av">${esc((i.title || "?").slice(0, 1).toUpperCase())}</span><span><b>${esc(i.title)}</b>${i.meta ? `<small>${esc(i.meta)}</small>` : ""}</span></figcaption></figure>`,
          )
          .join("")}</div>`,
      );
    case "faq":
      return wrap(
        `${head(sec)}<div class="faq">${sec.items.map((i) => `<details class="rv"><summary>${esc(i.title)}</summary><p>${esc(i.text)}</p></details>`).join("")}</div>`,
      );
    case "cta":
      return `<section><div class="wrap"><div class="banner rv"><h2>${em(sec.heading)}</h2>${sec.subheading ? `<p>${esc(sec.subheading)}</p>` : ""}${acts(sec, ctx, plan.navCta ?? { label: plan.askLabel, target: "chat" })}</div></div></section>`;
    case "contact": {
      const c = plan.contact;
      const card = (icon: string, text: string, href: string): string =>
        text
          ? `<a class="card rv" href="${esc(href)}" target="_blank" rel="noopener noreferrer"><span class="tile">${icon}</span><h3>${esc(text)}</h3></a>`
          : "";
      return wrap(
        `${head(sec)}<div class="grid">${card("✉️", c.email, `mailto:${c.email}`)}${card("📞", c.phone, `tel:${c.phone.replace(/[^+\d]/g, "")}`)}${c.address ? `<div class="card rv"><span class="tile">📍</span><h3>${esc(c.address)}</h3></div>` : ""}<div class="card rv"><span class="tile">💬</span><h3>${esc(plan.askLabel)}</h3>${plan.chatGreeting ? `<p>${esc(plan.chatGreeting)}</p>` : ""}<div class="acts"><a href="#" class="btn p" data-chat>${esc(plan.askLabel)}</a></div></div></div>`,
      );
    }
    default: {
      // "content": prose, with an optional key-points panel beside it.
      const copy = `${eyebrow}${sec.heading ? `<h2>${em(sec.heading)}</h2>` : ""}${sec.subheading ? `<p class="lead">${esc(sec.subheading)}</p>` : ""}<div class="prose">${paras(sec.body)}</div>${acts(sec, ctx)}`;
      return sec.items.length
        ? wrap(
            `<div class="split"><div class="rv">${copy}</div><div class="panel rv">${rows(sec.items, true)}</div></div>`,
          )
        : wrap(`<div class="narrow rv">${copy}</div>`);
    }
  }
}

// ---------- document ----------

const CSS = `*{box-sizing:border-box;margin:0}html{scroll-behavior:smooth}
body{font-family:var(--font);background:var(--bg);color:var(--text);line-height:1.65;-webkit-font-smoothing:antialiased;overflow-x:hidden}
a{color:inherit;text-decoration:none}.page[hidden]{display:none}
.wrap{max-width:1120px;margin:0 auto;padding:0 24px}
h1,h2,h3{font-family:var(--head);line-height:1.12;letter-spacing:-.02em}
h1{font-size:clamp(2.3rem,5.2vw,3.9rem);font-weight:800}h2{font-size:clamp(1.7rem,3.3vw,2.5rem);font-weight:700}
h1 em,h2 em{font-style:normal;background:var(--grad);-webkit-background-clip:text;background-clip:text;color:transparent}
.lead{color:var(--muted);font-size:1.1rem;max-width:620px;margin-top:18px}
.eyebrow{display:inline-block;font-size:.74rem;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:var(--p);background:var(--soft);padding:6px 12px;border-radius:999px;margin-bottom:18px}
.nav{position:sticky;top:0;z-index:50;background:color-mix(in srgb,var(--bg) 80%,transparent);backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);border-bottom:1px solid var(--line)}
.nav .wrap{display:flex;align-items:center;gap:24px;height:68px}
.brand{font-family:var(--head);font-weight:800;font-size:1.1rem;display:flex;align-items:center;gap:10px}
.brand i{width:32px;height:32px;border-radius:10px;background:var(--grad);color:var(--onp);display:grid;place-items:center;font-style:normal;font-size:.95rem}
.links{display:flex;gap:4px;margin-left:auto}
.links a{padding:8px 14px;border-radius:999px;font-size:.92rem;font-weight:500;color:var(--muted);transition:.2s}
.links a:hover,.links a.on{color:var(--text);background:var(--soft)}
.burger{display:none;margin-left:auto;width:42px;height:42px;border-radius:12px;border:1px solid var(--line2);background:none;color:var(--text);font-size:1.2rem;cursor:pointer}
.btn{display:inline-flex;align-items:center;justify-content:center;padding:12px 22px;border-radius:999px;font-weight:600;font-size:.95rem;border:1px solid transparent;cursor:pointer;transition:transform .15s,box-shadow .2s,border-color .2s}
.btn.p{background:var(--grad);color:var(--onp);box-shadow:0 12px 30px -12px var(--p)}.btn.p:hover{transform:translateY(-2px);box-shadow:0 18px 38px -12px var(--p)}
.btn.g{border-color:var(--line2);background:var(--surface)}.btn.g:hover{border-color:var(--p)}
.acts{display:flex;gap:12px;flex-wrap:wrap;margin-top:28px}.mid{display:flex;justify-content:center}
section{padding:84px 0}section.alt{background:var(--bg2)}
.hero{position:relative;overflow:hidden;padding:92px 0 84px}
.hero:before{content:"";position:absolute;top:-220px;right:-160px;width:680px;height:680px;border-radius:50%;background:radial-gradient(closest-side,var(--glow),transparent);pointer-events:none}
.hero .wrap{position:relative}.hero.center{text-align:center;padding:76px 0 44px}.hero.center .lead{margin-left:auto;margin-right:auto}.hero.center .acts{justify-content:center}
.split{display:grid;grid-template-columns:1.1fr .9fr;gap:56px;align-items:center}
.head{text-align:center;max-width:720px;margin:0 auto 50px}.head .lead{margin-left:auto;margin-right:auto}
.narrow{max-width:760px;margin:0 auto}.prose p{color:var(--muted);margin-top:16px;font-size:1.04rem}
.panel{background:var(--surface);border:1px solid var(--line);border-radius:22px;padding:14px;box-shadow:var(--shadow)}
.row{display:flex;gap:14px;align-items:flex-start;padding:16px}.row+.row{border-top:1px solid var(--line)}
.row b{display:block;font-size:.98rem}.row p{color:var(--muted);font-size:.9rem;margin-top:2px}
.tile{flex:none;width:44px;height:44px;border-radius:13px;background:var(--soft);display:grid;place-items:center;font-size:1.25rem}.tile.tk{color:var(--p);font-weight:800;font-size:1rem}
.grid{display:grid;gap:20px;grid-template-columns:repeat(auto-fit,minmax(250px,1fr))}
.card{display:block;background:var(--surface);border:1px solid var(--line);border-radius:18px;padding:26px;transition:transform .2s,border-color .2s,box-shadow .2s}
.card:hover{transform:translateY(-4px);border-color:var(--p);box-shadow:var(--shadow)}
.card h3{font-size:1.06rem;margin:16px 0 8px;line-height:1.3;letter-spacing:-.01em;overflow-wrap:anywhere}.card p{color:var(--muted);font-size:.94rem}
.num{width:38px;height:38px;border-radius:50%;background:var(--grad);color:var(--onp);display:grid;place-items:center;font-weight:800}
.stats{display:grid;gap:20px;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));text-align:center}
.stat b{display:block;font-family:var(--head);font-size:clamp(2rem,4vw,3rem);font-weight:800;background:var(--grad);-webkit-background-clip:text;background-clip:text;color:transparent}.stat span{color:var(--muted);font-size:.95rem}
.plan h3{margin-top:0}.plan.hot{border-color:var(--p);box-shadow:0 0 0 1px var(--p),var(--shadow)}
.price{font-family:var(--head);font-size:2.1rem;font-weight:800;margin:6px 0 10px}
.ticks{list-style:none;padding:0;margin:18px 0 24px}.ticks li{padding:7px 0 7px 28px;position:relative;font-size:.94rem;border-top:1px solid var(--line)}
.ticks li:before{content:"✓";position:absolute;left:2px;color:var(--p);font-weight:800}.plan .btn{width:100%}
.quote blockquote{font-size:1rem;line-height:1.7}.quote figcaption{display:flex;align-items:center;gap:12px;margin-top:20px}
.av{width:40px;height:40px;border-radius:50%;background:var(--grad);color:var(--onp);display:grid;place-items:center;font-weight:800}
.quote b{display:block;font-size:.92rem}.quote small{color:var(--muted)}
.faq{max-width:760px;margin:0 auto;display:grid;gap:12px}
details{background:var(--surface);border:1px solid var(--line);border-radius:14px;padding:0 20px}details[open]{border-color:var(--p)}
summary{cursor:pointer;font-weight:600;padding:18px 26px 18px 0;list-style:none;position:relative}summary::-webkit-details-marker{display:none}
summary:after{content:"+";position:absolute;right:0;top:14px;font-size:1.4rem;color:var(--p);transition:transform .2s}details[open] summary:after{transform:rotate(45deg)}
details p{color:var(--muted);padding-bottom:18px}
.banner{background:var(--grad);color:var(--onp);border-radius:28px;padding:64px 32px;text-align:center}
.banner h2 em{background:none;color:inherit;text-decoration:underline;text-decoration-thickness:3px;text-underline-offset:6px}
.banner p{max-width:560px;margin:14px auto 0;opacity:.85}.banner .acts{justify-content:center}
.banner .btn.p{background:var(--onp);color:var(--p);box-shadow:none}.banner .btn.g{background:transparent;border-color:currentColor;color:inherit}
footer{border-top:1px solid var(--line);padding:52px 0 96px;color:var(--muted);font-size:.92rem}
.foot{display:flex;flex-wrap:wrap;gap:36px;justify-content:space-between}.foot p{max-width:320px;margin-top:12px}
.foot nav{display:grid;gap:8px;align-content:start}.foot a:hover{color:var(--text)}.foot .brand{color:var(--text)}
.copy{margin-top:36px;padding-top:22px;border-top:1px solid var(--line);font-size:.82rem}
@keyframes rv{from{opacity:0;transform:translateY(18px)}}
.rv{animation:rv .6s ease backwards}
@supports (animation-timeline:view()){.rv{animation:rv linear backwards;animation-timeline:view();animation-range:entry 0% entry 30%}}
@media (prefers-reduced-motion:reduce){.rv{animation:none}html{scroll-behavior:auto}}
@media (max-width:860px){.split{grid-template-columns:1fr;gap:36px}section{padding:60px 0}.hero{padding:60px 0}.burger{display:block}.nav .btn{display:none}
.links{display:none;position:absolute;top:68px;left:0;right:0;flex-direction:column;padding:14px 24px 20px;background:var(--bg);border-bottom:1px solid var(--line)}body.open .links{display:flex}}`;

// Router + chat bridge. Pages switch in JS (no location change): the document
// runs in a sandboxed srcdoc iframe where hash navigation is unreliable.
const JS = `(function(){var d=document,pages=[].slice.call(d.querySelectorAll('.page'));
function go(slug){if(!pages.some(function(p){return p.dataset.page===slug}))return;
pages.forEach(function(p){p.hidden=p.dataset.page!==slug});
[].forEach.call(d.querySelectorAll('[data-nav]'),function(a){a.classList.toggle('on',a.dataset.nav===slug)});
d.body.classList.remove('open');window.scrollTo(0,0)}
d.addEventListener('click',function(e){var a=e.target.closest('a,button');if(!a)return;
if(a.dataset.nav){e.preventDefault();go(a.dataset.nav)}
else if(a.hasAttribute('data-chat')){e.preventDefault();parent.postMessage({type:'zyntral:open-chat',question:a.dataset.q||''},'*')}
else if(a.classList.contains('burger')){d.body.classList.toggle('open')}
else if((a.getAttribute('href')||'').charAt(0)==='#'){e.preventDefault()}})})();`;

// Sections only, for Studio's page fallback: links point at file paths
// (e.g. "menu.html") and the caller scopes FRAGMENT_CSS to its own tokens.
export function renderFragment(sections: Section[], paths: string[]): string {
  const ctx: Ctx = { plan: normPlan({}, ""), slugs: new Set(paths) };
  return sections
    .map((s, i) => renderSection(s, ctx, i % 2 === 1))
    .join("")
    .replace(
      /href="#" class="([^"]*)" data-nav="([^"]+)"/g,
      'href="$2" class="$1"',
    );
}
export const FRAGMENT_CSS = CSS;

export function renderSite(
  plan: Plan,
  rawPages: SitePage[],
): { html: string; accent: string } {
  const pages = rawPages.filter((p) => p.sections.length);
  if (!pages.some((p) => p.slug === "home")) {
    // The home page must exist; fall back to a hero built from the plan.
    pages.unshift({
      slug: "home",
      title: plan.pages[0]?.title || "Home",
      sections: normSections({
        sections: [
          { type: "hero", heading: plan.name, subheading: plan.tagline },
        ],
      }),
    });
  }
  const ctx: Ctx = { plan, slugs: new Set(pages.map((p) => p.slug)) };
  const theme = themeOf(plan.primary, plan.mode);
  const font = FONTS[plan.font];
  const navLinks = pages
    .map(
      (p, i) =>
        `<a href="#" data-nav="${esc(p.slug)}"${i ? "" : ' class="on"'}>${esc(p.title)}</a>`,
    )
    .join("");
  const brand = `<a href="#" class="brand" data-nav="home"><i>${esc(plan.name.slice(0, 1).toUpperCase())}</i>${esc(plan.name)}</a>`;
  const body = pages
    .map((p, i) => {
      let n = 0;
      const sections = p.sections
        .map((sec) =>
          renderSection(
            sec,
            ctx,
            sec.type !== "hero" && sec.type !== "cta" && n++ % 2 === 1,
          ),
        )
        .join("");
      return `<div class="page" data-page="${esc(p.slug)}"${i ? " hidden" : ""}>${sections}</div>`;
    })
    .join("");
  const c = plan.contact;
  const html =
    `<!doctype html><html lang="${esc(plan.lang)}"><head><meta charset="utf-8">` +
    `<meta name="viewport" content="width=device-width,initial-scale=1">` +
    `<title>${esc(plan.name)}${plan.tagline ? ` — ${esc(plan.tagline)}` : ""}</title>` +
    `<meta name="description" content="${esc(plan.tagline)}">` +
    `<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>` +
    // media=print + onload: the font CSS must never block first paint.
    `<link rel="stylesheet" href="https://fonts.googleapis.com/css2?${font.q}&display=swap" media="print" onload="this.media='all'">` +
    `<style>:root{${theme.vars}--font:${font.body},system-ui,-apple-system,"Segoe UI",sans-serif;--head:${font.head},system-ui,-apple-system,"Segoe UI",sans-serif}${CSS}</style></head><body>` +
    `<header class="nav"><div class="wrap">${brand}<nav class="links">${navLinks}</nav>${link(plan.navCta, "btn p", ctx)}<button class="burger" aria-label="Menu">☰</button></div></header>` +
    `<main>${body}</main>` +
    `<footer><div class="wrap"><div class="foot"><div>${brand}${plan.tagline ? `<p>${esc(plan.tagline)}</p>` : ""}</div><nav>${navLinks}</nav>` +
    `<nav>${c.email ? `<a href="mailto:${esc(c.email)}" target="_blank" rel="noopener noreferrer">${esc(c.email)}</a>` : ""}${c.phone ? `<span>${esc(c.phone)}</span>` : ""}${c.address ? `<span>${esc(c.address)}</span>` : ""}<a href="#" data-chat>${esc(plan.askLabel)}</a></nav></div>` +
    `<div class="copy">© ${new Date().getFullYear()} ${esc(plan.name)}${plan.footerNote ? ` · ${esc(plan.footerNote)}` : ""}</div></div></footer>` +
    `<script>${JS}</script></body></html>`;
  return { html, accent: theme.accent };
}

// Self-check (throws on failure). Run from the project root:
//   node -e "import('./convex/lib/siteRender.ts').then(m=>m.checkSiteRender())"
export function checkSiteRender(): void {
  const evil = '<script>alert(1)</script>"><img src=x onerror=alert(1)>';
  const plan = normPlan(
    {
      tagline: evil,
      primary: "not-a-colour",
      mode: "light",
      navCta: { label: "Go", target: "javascript:alert(1)" },
      contact: { email: "a@b.co" },
      pages: [
        { slug: "x", title: "Home", sections: ["hero", "bogus"] },
        { slug: "Pricing!", title: "Pricing", sections: ["pricing"] },
        { slug: "pricing", title: "Dup", sections: [] },
      ],
    },
    evil,
  );
  if (plan.pages[0].slug !== "home") throw new Error("first page must be home");
  if (new Set(plan.pages.map((p) => p.slug)).size !== 3)
    throw new Error("slugs must be unique");
  const all = SECTION_TYPES.map((type) => ({
    type,
    heading: `A *key* ${evil}`,
    body: "one\n\ntwo",
    items: [
      { icon: "⚡", title: evil, text: "t", meta: "$9", points: [evil] },
      { title: "b", text: "t", highlight: true },
    ],
    primaryCta: { label: "Buy", target: "pricing" },
    secondaryCta: { label: "X", target: "javascript:alert(1)" },
  }));
  const { html } = renderSite(plan, [
    { slug: "home", title: "Home", sections: normSections({ sections: all }) },
    {
      slug: "pricing",
      title: "Pricing",
      sections: normSections({ sections: all }),
    },
    { slug: "empty", title: "Empty", sections: normSections(null) },
  ]);
  if (!html.startsWith("<!doctype html>") || !html.endsWith("</html>"))
    throw new Error("must be a full document");
  if (html.includes("<script>alert") || html.includes("<img src=x"))
    throw new Error("model text must be escaped");
  if (/href="javascript:/i.test(html)) throw new Error("unsafe href");
  if (
    !html.includes('data-page="pricing"') ||
    html.includes('data-page="empty"')
  )
    throw new Error("pages: keep filled, drop empty");
  if (!html.includes('data-nav="pricing">Buy')) throw new Error("slug CTA");
  // Garbage in must still give a page, never throw.
  const bare = renderSite(normPlan(undefined, ""), []);
  if (!bare.html.includes('data-page="home"')) throw new Error("home fallback");
}
