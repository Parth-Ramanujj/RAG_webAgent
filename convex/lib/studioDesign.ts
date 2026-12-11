// Studio build: turns AI design tokens into a safe, consistent styles.css.
// Clamps values, fixes contrast (WCAG AA), derives a light/dark alternative,
// sanitises any extra CSS the model writes. Pure module.

import {
  FONTS,
  SCRIPT_FONT,
  presetFor,
  type DesignTokens,
  type SiteSpec,
} from "./studioDefaults";

const esc = (s: string): string =>
  String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

/* ---------------------------------------------------------------- colour */

export function normHex(v: unknown, fallback: string): string {
  const s = String(v ?? "").trim();
  if (/^#[0-9a-f]{6}$/i.test(s)) return s.toLowerCase();
  if (/^#[0-9a-f]{3}$/i.test(s))
    return ("#" + [...s.slice(1)].map((c) => c + c).join("")).toLowerCase();
  return fallback;
}
function rgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function toHex(r: number, g: number, b: number): string {
  return (
    "#" +
    [r, g, b]
      .map((x) =>
        Math.round(Math.min(255, Math.max(0, x)))
          .toString(16)
          .padStart(2, "0"),
      )
      .join("")
  );
}
function hsl(hex: string): [number, number, number] {
  const [r, g, b] = rgb(hex).map((x) => x / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l * 100];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h =
    max === r
      ? (g - b) / d + (g < b ? 6 : 0)
      : max === g
        ? (b - r) / d + 2
        : (r - g) / d + 4;
  return [h * 60, s * 100, l * 100];
}
function fromHsl(h: number, s: number, l: number): string {
  s /= 100;
  l /= 100;
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) =>
    l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return toHex(f(0) * 255, f(8) * 255, f(4) * 255);
}
export function luminance(hex: string): number {
  const [r, g, b] = rgb(hex).map((c) => {
    const x = c / 255;
    return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
}
// Move fg's lightness away from bg until the ratio is met.
export function ensureContrast(fg: string, bg: string, min: number): string {
  if (contrast(fg, bg) >= min) return fg;
  const [h, s, l0] = hsl(fg);
  const up = luminance(bg) < 0.4;
  for (let l = l0; l >= 0 && l <= 100; l += up ? 2 : -2) {
    const c = fromHsl(h, s, l);
    if (contrast(c, bg) >= min) return c;
  }
  return contrast("#ffffff", bg) > contrast("#000000", bg)
    ? "#ffffff"
    : "#000000";
}
const mix = (a: string, b: string, t: number): string => {
  const [x, y] = [rgb(a), rgb(b)];
  return toHex(
    x[0] + (y[0] - x[0]) * t,
    x[1] + (y[1] - x[1]) * t,
    x[2] + (y[2] - x[2]) * t,
  );
};

/* ---------------------------------------------------------------- tokens */

const clamp = (n: unknown, lo: number, hi: number, d: number): number => {
  const x = Number(n);
  return Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : d;
};
const pick = <T extends string>(v: unknown, allowed: readonly T[], d: T): T =>
  allowed.includes(String(v) as T) ? (String(v) as T) : d;

function fixColors(c: DesignTokens["colors"]): DesignTokens["colors"] {
  const out = { ...c };
  out.text = ensureContrast(out.text, out.bg, 7);
  out.text = ensureContrast(out.text, out.surface, 4.5);
  out.muted = ensureContrast(out.muted, out.bg, 4.5);
  out.muted = ensureContrast(out.muted, out.surface, 4.5);
  out.primary = ensureContrast(out.primary, out.bg, 3);
  if (contrast(out.onPrimary, out.primary) < 4.5) {
    out.onPrimary =
      contrast("#ffffff", out.primary) >= contrast("#0b0b0f", out.primary)
        ? "#ffffff"
        : "#0b0b0f";
    if (contrast(out.onPrimary, out.primary) < 4.5)
      out.primary = ensureContrast(out.primary, out.onPrimary, 4.5);
  }
  return out;
}

// raw = model output; fallback fills anything missing or invalid.
export function normTokens(raw: unknown, fallback: DesignTokens): DesignTokens {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<
    string,
    unknown
  >;
  const rc = (
    r.colors && typeof r.colors === "object" ? r.colors : {}
  ) as Record<string, unknown>;
  const f = fallback.colors;
  const colors = {
    bg: normHex(rc.bg, f.bg),
    surface: normHex(rc.surface, f.surface),
    text: normHex(rc.text, f.text),
    muted: normHex(rc.muted, f.muted),
    primary: normHex(rc.primary, f.primary),
    onPrimary: normHex(rc.onPrimary, f.onPrimary),
    accent: normHex(rc.accent, f.accent),
    border: normHex(rc.border, f.border),
  };
  const g = Array.isArray(r.gradient) ? r.gradient : [];
  return {
    scheme: luminance(colors.bg) < 0.25 ? "dark" : "light",
    colors: fixColors(colors),
    font: FONTS[String(r.font)] ? String(r.font) : fallback.font,
    radius: clamp(r.radius, 0, 32, fallback.radius),
    shadow: pick(
      r.shadow,
      ["none", "soft", "hard", "glow"] as const,
      fallback.shadow,
    ),
    spacing: pick(
      r.spacing,
      ["compact", "comfortable", "airy"] as const,
      fallback.spacing,
    ),
    typeScale: clamp(r.typeScale, 1.15, 1.5, fallback.typeScale),
    gradient: [0, 1, 2].map((i) => normHex(g[i], fallback.gradient[i])) as [
      string,
      string,
      string,
    ],
    pattern: pick(
      r.pattern,
      ["none", "dots", "grid", "noise", "lines", "mesh"] as const,
      fallback.pattern,
    ),
  };
}

// The other scheme, so a dark-mode toggle always has something to switch to.
export function altColors(t: DesignTokens): DesignTokens["colors"] {
  const [h, s] = hsl(t.colors.primary);
  const tint = Math.min(s, 30);
  const c =
    t.scheme === "dark"
      ? {
          bg: fromHsl(h, tint * 0.4, 98),
          surface: "#ffffff",
          text: fromHsl(h, 25, 10),
          muted: fromHsl(h, 10, 38),
          border: fromHsl(h, 15, 88),
        }
      : {
          bg: fromHsl(h, tint * 0.6, 6),
          surface: fromHsl(h, tint * 0.6, 10),
          text: fromHsl(h, 10, 95),
          muted: fromHsl(h, 8, 68),
          border: fromHsl(h, 15, 20),
        };
  return fixColors({
    ...c,
    primary: t.colors.primary,
    onPrimary: t.colors.onPrimary,
    accent: t.colors.accent,
  });
}

export function fontsHref(font: string, lang: string): string {
  const fams = [...(FONTS[font] ?? FONTS.inter).q];
  if (SCRIPT_FONT[lang]) fams.push(SCRIPT_FONT[lang].q);
  return `https://fonts.googleapis.com/css2?${fams.map((q) => `family=${q}`).join("&")}&display=swap`;
}

const SYS = `system-ui,-apple-system,"Segoe UI",Roboto,sans-serif`;
const SERIF = new Set(["fraunces", "playfair", "dmserif"]);

function vars(c: DesignTokens["colors"]): string {
  return (
    `--c-bg:${c.bg};--c-surface:${c.surface};--c-text:${c.text};--c-muted:${c.muted};` +
    `--c-primary:${c.primary};--c-on-primary:${c.onPrimary};--c-accent:${c.accent};--c-border:${c.border};`
  );
}

const PATTERN: Record<DesignTokens["pattern"], (t: DesignTokens) => string> = {
  none: () => "none",
  dots: (t) =>
    `radial-gradient(${mix(t.colors.border, t.colors.bg, 0.2)} 1px, transparent 1.4px)`,
  grid: (t) =>
    `linear-gradient(${mix(t.colors.border, t.colors.bg, 0.45)} 1px, transparent 1px), linear-gradient(90deg, ${mix(t.colors.border, t.colors.bg, 0.45)} 1px, transparent 1px)`,
  lines: (t) =>
    `repeating-linear-gradient(135deg, ${mix(t.colors.border, t.colors.bg, 0.5)} 0 1px, transparent 1px 14px)`,
  mesh: (t) =>
    `radial-gradient(at 15% 10%, ${t.gradient[0]}22, transparent 45%), radial-gradient(at 85% 20%, ${t.gradient[1]}1f, transparent 45%), radial-gradient(at 50% 90%, ${t.gradient[2]}18, transparent 50%)`,
  noise: () =>
    `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='2'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)' opacity='.05'/%3E%3C/svg%3E")`,
};

export function tokensToCss(t: DesignTokens, lang: string): string {
  const f = FONTS[t.font] ?? FONTS.inter;
  const script = SCRIPT_FONT[lang] ? `"${SCRIPT_FONT[lang].family}",` : "";
  const stack = (fam: string) =>
    `"${fam}",${script}${SERIF.has(t.font) && fam === f.head ? "Georgia,serif" : SYS}`;
  const space = {
    compact: "clamp(3rem,6vw,4.5rem)",
    comfortable: "clamp(4rem,8vw,6.5rem)",
    airy: "clamp(5rem,11vw,9rem)",
  }[t.spacing];
  const shadow = {
    none: "none",
    soft: "0 18px 50px -24px rgba(0,0,0,.35)",
    hard: `6px 6px 0 ${t.colors.text}`,
    glow: `0 0 0 1px ${t.colors.border}, 0 20px 60px -20px ${t.colors.primary}66`,
  }[t.shadow];
  const r = t.radius;
  const k = t.typeScale;
  const size = (n: number) => `${Math.round(Math.pow(k, n) * 100) / 100}rem`;
  const alt = t.scheme === "dark" ? "light" : "dark";
  const pattern = PATTERN[t.pattern](t);
  const patternSize =
    t.pattern === "dots"
      ? "22px 22px"
      : t.pattern === "grid"
        ? "48px 48px"
        : "auto";
  return `:root{${vars(t.colors)}--grad:linear-gradient(135deg,${t.gradient.join(",")});--radius:${r}px;--radius-sm:${Math.round(r * 0.6)}px;--radius-lg:${Math.round(r * 1.6)}px;--shadow:${shadow};--font-head:${stack(f.head)};--font-body:${stack(f.body)};--space:${space};--gap:clamp(1rem,2.5vw,1.75rem);--maxw:1200px;color-scheme:${t.scheme}}
[data-theme="${alt}"]{${vars(altColors(t))}color-scheme:${alt}}
*,*::before,*::after{box-sizing:border-box}
html{-webkit-text-size-adjust:100%;scroll-behavior:smooth}
body{margin:0;background-color:var(--c-bg);background-image:${pattern};background-size:${patternSize};color:var(--c-text);font-family:var(--font-body);font-size:1.0625rem;line-height:1.65;-webkit-font-smoothing:antialiased;overflow-x:hidden;transition:background-color .3s,color .3s}
img,svg,video,canvas{max-width:100%}
a{color:inherit;text-underline-offset:.2em}
h1,h2,h3,h4,h5{font-family:var(--font-head);line-height:1.1;letter-spacing:-.02em;margin:0 0 .5em;text-wrap:balance}
h1{font-size:clamp(2.4rem,6vw,${size(5)})}h2{font-size:clamp(1.9rem,4vw,${size(4)})}h3{font-size:${size(2)}}h4{font-size:${size(1)}}
p{margin:0 0 1em}ul,ol{padding-left:1.2em}
::selection{background:var(--c-primary);color:var(--c-on-primary)}
:focus-visible{outline:2px solid var(--c-primary);outline-offset:3px}
.container{width:min(var(--maxw),100% - 2.5rem);margin-inline:auto}
.section{padding-block:var(--space);position:relative}
.section-alt{background:var(--c-surface)}
.eyebrow{display:inline-block;font-size:.78rem;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:var(--c-primary);margin-bottom:1rem}
.lead{font-size:clamp(1.1rem,1.6vw,1.3rem);color:var(--c-muted);max-width:62ch}
.muted{color:var(--c-muted)}
.gradient-text{background:var(--grad);-webkit-background-clip:text;background-clip:text;color:transparent}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:.5em;padding:.85em 1.5em;border-radius:var(--radius);border:1px solid transparent;font:600 1rem/1.2 var(--font-body);text-decoration:none;cursor:pointer;transition:transform .2s,box-shadow .2s,background .2s,color .2s}
.btn:hover{transform:translateY(-2px)}
.btn-primary{background:var(--c-primary);color:var(--c-on-primary);box-shadow:0 10px 30px -12px var(--c-primary)}
.btn-ghost{background:transparent;color:var(--c-text);border-color:var(--c-border)}
.btn-ghost:hover{border-color:var(--c-primary)}
.btn-lg{padding:1.05em 1.9em;font-size:1.08rem}
.card{background:var(--c-surface);border:1px solid var(--c-border);border-radius:var(--radius);padding:clamp(1.25rem,2.5vw,2rem);box-shadow:var(--shadow)}
.badge{display:inline-flex;align-items:center;gap:.4em;padding:.3em .8em;border-radius:999px;font-size:.8rem;font-weight:600;background:color-mix(in srgb,var(--c-primary) 14%,transparent);color:var(--c-primary)}
.grid{display:grid;gap:var(--gap)}
.grid-2{grid-template-columns:repeat(auto-fit,minmax(min(100%,320px),1fr))}
.grid-3{grid-template-columns:repeat(auto-fit,minmax(min(100%,260px),1fr))}
.grid-4{grid-template-columns:repeat(auto-fit,minmax(min(100%,210px),1fr))}
.split{display:grid;grid-template-columns:1.1fr .9fr;gap:clamp(2rem,5vw,4rem);align-items:center}
.stack>*+*{margin-top:1rem}
.center{text-align:center}.center .lead{margin-inline:auto}
label{display:block;font-weight:600;margin-bottom:.35rem}
input,select,textarea{font:inherit;width:100%;padding:.8rem 1rem;border-radius:var(--radius-sm);border:1px solid var(--c-border);background:var(--c-surface);color:var(--c-text)}
input:focus,select:focus,textarea:focus{outline:2px solid var(--c-primary);outline-offset:1px}
.field{margin-bottom:1rem}
.site-header{position:sticky;top:0;z-index:60;background:color-mix(in srgb,var(--c-bg) 86%,transparent);backdrop-filter:blur(12px);border-bottom:1px solid color-mix(in srgb,var(--c-border) 60%,transparent)}
.site-header>.container{display:flex;align-items:center;justify-content:space-between;gap:1rem;min-height:70px}
.brand{font-family:var(--font-head);font-weight:800;font-size:1.25rem;text-decoration:none;letter-spacing:-.02em}
.nav-links{display:flex;align-items:center;gap:clamp(.75rem,2vw,1.75rem)}
.nav-links a{text-decoration:none;color:var(--c-muted);font-weight:500;transition:color .2s}
.nav-links a:hover,.nav-links a.active{color:var(--c-text)}
.nav-links .btn{color:var(--c-on-primary)}
.menu-btn{background:none;border:1px solid var(--c-border);border-radius:var(--radius-sm);color:var(--c-text);width:44px;height:44px;font-size:1.2rem;cursor:pointer}
.site-footer{border-top:1px solid var(--c-border);padding-block:clamp(3rem,6vw,4.5rem) 2rem;color:var(--c-muted);margin-top:2rem}
.footer-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:2rem}
.site-footer h4{color:var(--c-text);font-size:1rem}
.site-footer a{text-decoration:none}.site-footer a:hover{color:var(--c-text)}
.site-footer ul{list-style:none;padding:0;margin:0;display:grid;gap:.5rem}
.copyright{margin-top:2.5rem;padding-top:1.5rem;border-top:1px solid var(--c-border);font-size:.88rem}
@media (max-width:900px){.split{grid-template-columns:1fr}}
@media (prefers-reduced-motion:reduce){html{scroll-behavior:auto}*{transition:none!important}}
`;
}

/* ------------------------------------------------------------- sanitiser */

const FONT_HOSTS = /^https:\/\/fonts\.(googleapis|gstatic)\.com\//i;
export function sanitizeCss(
  css: string,
  max = 40_000,
): { css: string; removed: string[] } {
  const removed: string[] = [];
  let out = String(css || "").replace(/<\/?style[^>]*>/gi, "");
  out = out.replace(
    /@import\s+(?:url\()?\s*['"]?([^'")\s;]+)['"]?\s*\)?[^;]*;?/gi,
    (m, url: string) => {
      if (FONT_HOSTS.test(url)) return m;
      removed.push(`@import ${url.slice(0, 80)}`);
      return "";
    },
  );
  out = out.replace(
    /url\(\s*(['"]?)([^'")]*)\1\s*\)/gi,
    (m, _q, url: string) => {
      const u = url.trim();
      if (
        /^data:image\/(svg\+xml|png|gif|webp|jpeg)/i.test(u) ||
        u.startsWith("#") ||
        FONT_HOSTS.test(u)
      )
        return m;
      removed.push(`url(${u.slice(0, 60)})`);
      return "none";
    },
  );
  out = out.replace(
    /expression\s*\(|javascript:|behavior\s*:|-moz-binding/gi,
    (m) => {
      removed.push(m);
      return "/*blocked*/";
    },
  );
  if (out.length > max) {
    out = out.slice(0, out.lastIndexOf("}", max) + 1);
    removed.push("truncated");
  }
  return { css: out, removed };
}

// Prefix every selector with `scope` (used to drop the Pro renderer's CSS
// into a Studio page without touching the rest of it).
export function scopeCss(css: string, scope: string): string {
  let out = "";
  let i = 0;
  while (i < css.length) {
    const open = css.indexOf("{", i);
    if (open < 0) break;
    const sel = css.slice(i, open).trim();
    let depth = 1;
    let j = open + 1;
    while (j < css.length && depth) {
      if (css[j] === "{") depth++;
      else if (css[j] === "}") depth--;
      j++;
    }
    const body = css.slice(open + 1, j - 1);
    if (/^@(media|supports)/.test(sel))
      out += `${sel}{${scopeCss(body, scope)}}`;
    else if (sel.startsWith("@")) out += `${sel}{${body}}`;
    else
      out +=
        sel
          .split(",")
          .map((s) => {
            const x = s.trim();
            if (/^(html|body|:root|\*)$/.test(x))
              return x === "*" ? `${scope} *` : scope;
            return `${scope} ${x.replace(/^(html|body)\b\s*/, "")}`;
          })
          .join(",") + `{${body}}`;
    i = j;
  }
  return out;
}

/* ------------------------------------------------------ default chrome */

export function defaultHeader(spec: SiteSpec): string {
  const nav = spec.pages
    .filter((p) => p.inNav && p.path !== "index.html")
    .slice(0, 6);
  const cta = spec.navigation.ctaLabel
    ? `<a class="btn btn-primary" href="${esc(spec.navigation.ctaTarget || "contact.html")}">${esc(spec.navigation.ctaLabel)}</a>`
    : "";
  return (
    `<header class="site-header" data-ui="header"><div class="container">` +
    `<a class="brand" href="index.html">${esc(spec.brand.name)}</a>` +
    `<nav data-ui="nav" aria-label="Main"><button class="menu-btn" data-ui-menu-button aria-label="Menu">☰</button>` +
    `<div class="nav-links" data-ui-menu><a href="index.html">${esc(spec.pages[0]?.title || "Home")}</a>` +
    nav.map((p) => `<a href="${esc(p.path)}">${esc(p.title)}</a>`).join("") +
    cta +
    `</div></nav></div></header>`
  );
}

export function defaultFooter(spec: SiteSpec): string {
  const pages = spec.pages.filter((p) => p.path !== "404.html").slice(0, 8);
  const c = spec.contact;
  const contact = [
    c.email && `<li><a href="mailto:${esc(c.email)}">${esc(c.email)}</a></li>`,
    c.phone &&
      `<li><a href="tel:${esc(c.phone.replace(/[^\d+]/g, ""))}">${esc(c.phone)}</a></li>`,
    c.address && `<li>${esc(c.address)}</li>`,
    `<li><button class="btn btn-ghost" data-chat>💬</button></li>`,
  ]
    .filter(Boolean)
    .join("");
  return (
    `<footer class="site-footer"><div class="container"><div class="footer-grid">` +
    `<div><a class="brand" href="index.html">${esc(spec.brand.name)}</a><p>${esc(spec.brand.tagline)}</p></div>` +
    `<div><h4>${esc(spec.navigation.footerColumns[0] || "Pages")}</h4><ul>${pages.map((p) => `<li><a href="${esc(p.path)}">${esc(p.title)}</a></li>`).join("")}</ul></div>` +
    `<div><h4>${esc(spec.navigation.footerColumns[1] || "Contact")}</h4><ul>${contact}</ul></div>` +
    `</div><p class="copyright">© ${new Date().getFullYear()} ${esc(spec.brand.name)}</p></div></footer>`
  );
}

/* ------------------------------------------------------------ self-check */

// Run: node -e "import('./convex/lib/studioDesign.ts').then(m=>m.checkStudioDesign())"
export function checkStudioDesign(): void {
  const ok = (cond: unknown, msg: string) => {
    if (!cond) throw new Error(`checkStudioDesign: ${msg}`);
  };
  ok(
    Math.abs(contrast("#ffffff", "#000000") - 21) < 0.01,
    "contrast black/white = 21",
  );
  ok(
    contrast(ensureContrast("#777777", "#ffffff", 4.5), "#ffffff") >= 4.5,
    "ensureContrast darkens on light bg",
  );
  ok(
    contrast(ensureContrast("#333333", "#050505", 4.5), "#050505") >= 4.5,
    "ensureContrast lightens on dark bg",
  );
  const fb = presetFor("restaurant warm");
  const t = normTokens(
    {
      colors: {
        bg: "#ffffff",
        text: "#eeeeee",
        muted: "#f0f0f0",
        primary: "#ffff00",
        onPrimary: "#ffffff",
      },
      radius: 400,
      font: "comic",
      typeScale: 9,
      gradient: ["red"],
    },
    fb,
  );
  ok(t.radius === 32 && t.typeScale === 1.5, "clamps radius and type scale");
  ok(t.font === fb.font, "unknown font falls back");
  ok(contrast(t.colors.text, t.colors.bg) >= 7, "text contrast fixed");
  ok(contrast(t.colors.muted, t.colors.bg) >= 4.5, "muted contrast fixed");
  ok(
    contrast(t.colors.onPrimary, t.colors.primary) >= 4.5,
    "button text contrast fixed",
  );
  ok(t.gradient[0] === fb.gradient[0], "bad gradient colour falls back");
  ok(t.scheme === "light", "scheme from background");
  const alt = altColors(t);
  ok(
    luminance(alt.bg) < 0.1 && contrast(alt.text, alt.bg) >= 7,
    "dark alternative readable",
  );
  const css = tokensToCss(t, "gu");
  ok(
    css.includes("--c-primary:") &&
      css.includes('[data-theme="dark"]') &&
      css.includes("Noto Sans Gujarati"),
    "css has vars, alt theme, script font",
  );
  ok(
    fontsHref("fraunces", "gu").includes("Noto+Sans+Gujarati") &&
      fontsHref("x", "en").includes("Inter"),
    "font href",
  );
  const s = sanitizeCss(
    `@import url(https://evil.example/x.css);@import "https://fonts.googleapis.com/css2?family=Inter";.a{background:url(https://evil.example/a.png);width:expression(alert(1))}.b{background:url("data:image/svg+xml,%3Csvg%3E")}</style><script>`,
  );
  ok(
    !s.css.includes("evil.example") &&
      s.css.includes("fonts.googleapis.com") &&
      s.css.includes("data:image/svg+xml"),
    "sanitizer keeps allowlist only",
  );
  ok(
    !/expression\(/i.test(s.css) && !/<\/style/i.test(s.css),
    "sanitizer blocks expression and tag break-out",
  );
  ok(sanitizeCss("a{b:c}".repeat(100), 50).css.length <= 50, "size cap");
  const sc = scopeCss(
    "body{a:b}h1,.x{c:d}@media (max-width:9px){section{e:f}}@keyframes rv{from{opacity:0}}",
    ".zpro",
  );
  ok(
    sc.includes(".zpro{a:b}") &&
      sc.includes(".zpro h1,.zpro .x{c:d}") &&
      sc.includes("@media (max-width:9px){.zpro section{e:f}}") &&
      sc.includes("@keyframes rv{from{opacity:0}}"),
    "scopeCss",
  );
  console.log("checkStudioDesign: ok");
}
