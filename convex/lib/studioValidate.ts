// Studio build: checks and auto-repairs one AI-written page before it is saved.
// Hard errors go back to the model once (repair call); what is still wrong
// after that sends the page down the fallback ladder. Pure module.

import { parse } from "acorn";
import { ALIASES, FX_NAMES, SCENES, UI_NAMES } from "./studioKit";
import { sanitizeCss } from "./studioDesign";
import { samePage } from "./studioDefaults";

export interface PageOut {
  html: string;
  css: string;
  js: string;
}
export interface Checked extends PageOut {
  errors: string[]; // must be fixed by the model
  jsErrors: string[]; // page still works without its script: drop js if these remain
  warnings: string[];
  fixes: string[];
}

// Child markers of kit components (data-ui-<part> attributes).
const UI_PARTS = new Set([
  "tab", "tab-panel", "menu", "menu-button", "mega-panel", "step", "next", "prev", "item",
  "grid", "search", "sort", "filter", "count", "total", "billing", "period", "qty",
  "variant", "price", "summary", "success", "results",
]);
export const MAX_JS_LINES = 80;
export const PAGE_BUDGET = 160_000; // html+css+js chars; keeps 100 pages far under the doc cap

const VOID = new Set([
  "area",
  "base",
  "br",
  "col",
  "embed",
  "hr",
  "img",
  "input",
  "link",
  "meta",
  "source",
  "track",
  "wbr",
]);
const TAG_RE =
  /<!--[\s\S]*?-->|<(\/?)([a-zA-Z][\w-]*)((?:[^>"']|"[^"]*"|'[^']*')*?)(\/?)>/g;
const ATTR_RE = /([^\s=/"'>]+)(?:\s*=\s*("[^"]*"|'[^']*'|[^\s>]+))?/g;
const escAttr = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

type Attr = [name: string, value: string | null];
function attrs(src: string): Attr[] {
  const out: Attr[] = [];
  for (const m of src.matchAll(ATTR_RE)) {
    const v = m[2];
    out.push([
      m[1].toLowerCase(),
      v == null ? null : v.replace(/^["']|["']$/g, ""),
    ]);
  }
  return out;
}
const attrStr = (list: Attr[]) =>
  list
    .map(([n, v]) => (v == null ? ` ${n}` : ` ${n}="${escAttr(v)}"`))
    .join("");
const get = (list: Attr[], n: string) =>
  list.find((a) => a[0] === n)?.[1] ?? null;
const set = (list: Attr[], n: string, v: string | null): Attr[] => {
  const rest = list.filter((a) => a[0] !== n);
  return v === null ? rest : [...rest, [n, v]];
};

export function lev(a: string, b: string): number {
  const d = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = d[0];
    d[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const t = d[j];
      d[j] = Math.min(
        d[j] + 1,
        d[j - 1] + 1,
        prev + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
      prev = t;
    }
  }
  return d[b.length];
}
function closest(
  name: string,
  valid: readonly string[],
  maxDist = 2,
): string | null {
  const n = name.toLowerCase().trim();
  if (valid.includes(n)) return n;
  if (ALIASES[n] && valid.includes(ALIASES[n])) return ALIASES[n];
  let best: string | null = null;
  let dist = maxDist + 1;
  for (const v of valid) {
    const x = lev(n, v);
    if (x < dist) {
      dist = x;
      best = v;
    }
  }
  return best;
}

function fixPath(
  href: string,
  paths: string[],
  ids: Set<string>,
): string | null {
  const h = href.trim();
  if (/^(https?:|mailto:|tel:|sms:)/i.test(h)) return h;
  if (/^(javascript|data|vbscript):/i.test(h)) return null;
  if (h === "" || h === "#") return "#";
  if (h.startsWith("#")) return ids.has(h.slice(1)) ? h : "#";
  const [raw, hash] = h.replace(/^(\.\/|\/)+/, "").split("#");
  const file = raw.split("?")[0] || "index.html";
  const withExt = /\.html?$/i.test(file)
    ? file.toLowerCase()
    : `${file.toLowerCase().replace(/\/$/, "")}.html`;
  const hit =
    paths.find((p) => p === withExt) ??
    paths.find((p) => samePage(p, withExt)) ??
    paths.find(
      (p) => lev(p, withExt) <= Math.max(2, Math.floor(withExt.length * 0.25)),
    );
  if (!hit) return null;
  return hash ? `${hit}#${hash}` : hit;
}

function checkJs(js: string): string[] {
  const errs: string[] = [];
  if (!js.trim()) return errs;
  const lines = js.split("\n").filter((l) => l.trim()).length;
  if (lines > MAX_JS_LINES)
    errs.push(
      `js has ${lines} lines (max ${MAX_JS_LINES}); use kit components instead`,
    );
  let ast: unknown;
  try {
    ast = parse(js, { ecmaVersion: "latest", sourceType: "script" });
  } catch (e) {
    errs.push(`js syntax error: ${(e as Error).message}`);
    return errs;
  }
  const BAD_ID = new Set([
    "eval",
    "Function",
    "fetch",
    "XMLHttpRequest",
    "WebSocket",
    "EventSource",
    "localStorage",
    "sessionStorage",
    "indexedDB",
    "importScripts",
    "Worker",
    "SharedWorker",
  ]);
  const BAD_PROP = new Set([
    "cookie",
    "top",
    "parent",
    "opener",
    "frameElement",
  ]);
  const seen = new Set<string>();
  const walk = (n: unknown): void => {
    if (!n || typeof n !== "object") return;
    if (Array.isArray(n)) return n.forEach(walk);
    const node = n as Record<string, unknown> & { type?: string };
    if (node.type === "Identifier" && BAD_ID.has(node.name as string))
      seen.add(node.name as string);
    if (node.type === "ImportExpression") seen.add("import()");
    // Navigation and blocking dialogs break the host frame.
    if (node.type === "Identifier" && ["location", "history", "alert", "confirm", "prompt"].includes(node.name as string))
      seen.add(node.name as string);
    if (node.type === "MemberExpression" && !node.computed) {
      const p = (node.property as { name?: string })?.name;
      if (p === "location" || p === "open" && (node.object as { name?: string })?.name === "window") seen.add(`.${p}`);
    }
    if (node.type === "MemberExpression" && !node.computed) {
      const p = (node.property as { name?: string })?.name;
      if (p && BAD_PROP.has(p)) seen.add(`.${p}`);
    }
    for (const k in node)
      if (k !== "type" && typeof node[k] === "object") walk(node[k]);
  };
  walk(ast);
  if (seen.size) errs.push(`js uses blocked APIs: ${[...seen].join(", ")}`);
  // The kit already runs forms, steppers, tabs, carts and menus.
  if (/data-ui|['"]submit['"]|\.submit\b|onsubmit/.test(js))
    errs.push("js must not handle forms or kit components (data-ui); the kit does that — remove this code");
  return errs;
}

const PLACEHOLDER =
  /lorem ipsum|\[\s*(your|company|insert|business|name|phone|email|address|city|tagline|logo)[^\]]{0,30}\]|\{\{[^}]*\}\}|your company name|placeholder text/i;

// minText: visible characters this kind of page should at least have.
export function validatePage(
  page: Partial<PageOut>,
  paths: string[],
  minText = 200,
  require: string[] = [],
): Checked {
  const fixes: string[] = [];
  const warnings: string[] = [];
  const errors: string[] = [];
  let html = String(page.html ?? "");
  let css = String(page.css ?? "");
  let js = String(page.js ?? "");

  // Inline <style>/<script> move to their fields; then only the inside of <body>.
  html = html.replace(/<style[^>]*>([\s\S]*?)<\/style>/gi, (_, c: string) => {
    css += "\n" + c;
    fixes.push("moved <style> to css");
    return "";
  });
  html = html.replace(
    /<script\b([^>]*)>([\s\S]*?)<\/script>/gi,
    (_, a: string, c: string) => {
      if (/\bsrc\s*=/.test(a)) fixes.push("removed external <script>");
      else if (c.trim()) {
        js += "\n" + c;
        fixes.push("moved <script> to js");
      }
      return "";
    },
  );
  const body = html.match(/<body[^>]*>([\s\S]*)<\/body>/i);
  if (body) {
    html = body[1];
    fixes.push("kept only <body> content");
  }
  html = html.replace(
    /<!doctype[^>]*>|<\/?(html|head|body)\b[^>]*>|<meta[^>]*>|<title[^>]*>[\s\S]*?<\/title>/gi,
    "",
  );
  html = html.replace(/<link\b[^>]*>/gi, () => {
    fixes.push("removed <link>");
    return "";
  });
  html = html.replace(
    /<(iframe|object|embed|base|form\s+action=["']?https?:)[^>]*>(?:[\s\S]*?<\/(iframe|object)>)?/gi,
    () => {
      fixes.push("removed embedded frame/object");
      return "";
    },
  );

  const cutMidTag = /<[a-zA-Z][^>]*$/.test(html.trimEnd());
  // Collect ids first so in-page anchors can be checked.
  const ids = new Set<string>();
  for (const m of html.matchAll(/\sid\s*=\s*["']([^"']+)["']/gi)) ids.add(m[1]);

  // One pass over tags: balance, attributes, kit names, links, a11y basics.
  const stack: string[] = [];
  const seenIds = new Set<string>();
  const fxUsed = new Set<string>();
  const uiUsed = new Set<string>();
  let labelDepth = 0;
  const labelFor = new Set(
    [...html.matchAll(/\sfor\s*=\s*["']([^"']+)["']/gi)].map((m) => m[1]),
  );
  html = html.replace(
    TAG_RE,
    (m, close: string, rawName: string, rawAttrs: string) => {
      if (m.startsWith("<!--")) return "";
      const name = rawName.toLowerCase();
      if (close) {
        const at = stack.lastIndexOf(name);
        if (at < 0) {
          fixes.push(`dropped stray </${name}>`);
          return "";
        }
        const closed = stack.splice(at).reverse();
        if (closed.length > 1)
          fixes.push(
            `closed <${closed.slice(0, -1).join(">, <")}> before </${name}>`,
          );
        if (name === "label") labelDepth = Math.max(0, labelDepth - 1);
        return closed.map((t) => `</${t}>`).join("");
      }
      let list = attrs(rawAttrs);
      // Inline event handlers would be page JS outside the validator's view.
      if (list.some(([n]) => n.startsWith("on"))) {
        list = list.filter(([n]) => !n.startsWith("on"));
        fixes.push("removed inline on* handler");
      }
      const id = get(list, "id");
      if (id) {
        if (seenIds.has(id)) {
          let k = 2;
          while (ids.has(`${id}-${k}`)) k++;
          ids.add(`${id}-${k}`);
          list = set(list, "id", `${id}-${k}`);
          fixes.push(`renamed duplicate id #${id}`);
        }
        seenIds.add(get(list, "id")!);
      }
      // Common slips: a part marker written as a component ("tab-panel"),
      // or an effect in data-ui / a component in data-fx.
      {
        const uiT = (get(list, "data-ui") ?? "").split(/\s+/).filter(Boolean);
        const fxT = (get(list, "data-fx") ?? "").split(/\s+/).filter(Boolean);
        if (uiT.length || fxT.length) {
          const keepUi: string[] = [];
          const keepFx: string[] = [];
          for (const t of uiT) {
            if (UI_PARTS.has(t)) {
              list = set(list, `data-ui-${t}`, get(list, `data-ui-${t}`) ?? "");
              fixes.push(`data-ui "${t}" -> data-ui-${t}`);
            } else if (!UI_NAMES.includes(t as never) && FX_NAMES.includes(t as never)) {
              keepFx.push(t);
              fixes.push(`moved "${t}" from data-ui to data-fx`);
            } else keepUi.push(t);
          }
          for (const t of fxT) {
            if (!FX_NAMES.includes(t as never) && UI_NAMES.includes(t as never)) {
              keepUi.push(t);
              fixes.push(`moved "${t}" from data-fx to data-ui`);
            } else keepFx.push(t);
          }
          if (uiT.length) list = set(list, "data-ui", keepUi.length ? keepUi.join(" ") : null);
          if (keepUi.length && !uiT.length) list = set(list, "data-ui", keepUi.join(" "));
          if (fxT.length || keepFx.length) list = set(list, "data-fx", keepFx.length ? keepFx.join(" ") : null);
        }
      }
      const fx = get(list, "data-fx");
      if (fx != null) {
        const names = fx
          .split(/\s+/)
          .filter(Boolean)
          .map((n) => {
            const c = closest(n, FX_NAMES);
            if (c !== n)
              fixes.push(
                c
                  ? `data-fx "${n}" -> "${c}"`
                  : `dropped unknown data-fx "${n}"`,
              );
            return c;
          })
          .filter((n): n is string => !!n);
        names.forEach((n) => fxUsed.add(n));
        list = set(
          list,
          "data-fx",
          names.length ? [...new Set(names)].join(" ") : null,
        );
        const scene = get(list, "data-fx-scene");
        if (
          scene != null &&
          !SCENES.includes(scene as (typeof SCENES)[number])
        ) {
          const c = closest(scene, SCENES, 3) ?? "particles";
          list = set(list, "data-fx-scene", c);
          fixes.push(`scene "${scene}" -> "${c}"`);
        }
      }
      const ui = get(list, "data-ui");
      if (ui != null) {
        const names = ui
          .split(/\s+/)
          .filter(Boolean)
          .map((n) => {
            const c = closest(n, UI_NAMES);
            if (c !== n)
              fixes.push(
                c
                  ? `data-ui "${n}" -> "${c}"`
                  : `dropped unknown data-ui "${n}"`,
              );
            return c;
          })
          .filter((n): n is string => !!n);
        names.forEach((n) => uiUsed.add(n));
        list = set(
          list,
          "data-ui",
          names.length ? [...new Set(names)].join(" ") : null,
        );
      }
      for (const attr of ["href", "action"] as const) {
        const href = get(list, attr);
        if (href == null || attr === "action") {
          if (attr === "action" && href != null)
            list = set(list, "action", null);
          continue;
        }
        const fixed = fixPath(href, paths, ids);
        if (fixed !== href) {
          fixes.push(fixed ? `link ${href} -> ${fixed}` : `unlinked ${href}`);
          list = set(list, "href", fixed);
        }
        if (fixed && /^https?:/i.test(fixed)) {
          list = set(
            set(list, "target", "_blank"),
            "rel",
            "noopener noreferrer",
          );
        }
      }
      const src = get(list, "src");
      if (src != null && !/^data:image\//i.test(src)) {
        list = set(list, "src", null);
        fixes.push(`removed external src ${src.slice(0, 40)}`);
      }
      if (name === "img" && get(list, "alt") == null)
        list = set(list, "alt", "");
      if (name === "label") labelDepth++;
      if (
        (name === "input" || name === "select" || name === "textarea") &&
        get(list, "type") !== "hidden"
      ) {
        const labelled =
          labelDepth > 0 ||
          get(list, "aria-label") ||
          (get(list, "id") && labelFor.has(get(list, "id")!));
        if (!labelled) {
          list = set(
            list,
            "aria-label",
            get(list, "placeholder") || get(list, "name") || "Field",
          );
          fixes.push(`added aria-label to <${name}>`);
        }
      }
      if (!VOID.has(name) && !m.endsWith("/>")) stack.push(name);
      return `<${name}${attrStr(list)}${VOID.has(name) ? "" : ""}>`;
    },
  );
  // Output that stops mid-tag or leaves many tags open was cut off.
  if (stack.length >= 3 || cutMidTag)
    errors.push("html is cut off before the end; write the complete page");
  if (stack.length) {
    fixes.push(`closed unclosed <${stack.join(">, <")}>`);
    html += stack
      .reverse()
      .map((t) => `</${t}>`)
      .join("");
  }

  // Icon-only buttons and links need a name for screen readers.
  html = html.replace(
    /<(button|a)\b([^>]*)>([\s\S]*?)<\/\1>/gi,
    (m, tag: string, a: string, inner: string) => {
      if (/aria-label=/i.test(a)) return m;
      const text = inner.replace(/<[^>]+>/g, "").trim();
      if (/\p{L}|\p{N}/u.test(text)) return m;
      const label =
        a.match(/title="([^"]+)"/)?.[1] ||
        a.match(/data-ui="([^"]+)"/)?.[1]?.replace(/-/g, " ") ||
        (/data-chat/.test(a) ? "Open chat" : tag === "a" ? "Link" : "Button");
      fixes.push(`added aria-label to icon-only <${tag}>`);
      return `<${tag}${a} aria-label="${escAttr(label)}">${inner}</${tag}>`;
    },
  );

  const before = html.length;
  html = html.replace(/<section\b[^>]*>\s*<\/section>/gi, "");
  if (html.length !== before) fixes.push("removed empty <section>");

  // Heading order is reported only.
  let last = 1;
  for (const m of html.matchAll(/<h([1-6])\b/gi)) {
    const lvl = Number(m[1]);
    if (lvl > last + 1) warnings.push(`heading jumps from h${last} to h${lvl}`);
    last = lvl;
  }
  if ((html.match(/<h1\b/gi) ?? []).length > 1)
    warnings.push("more than one <h1>");

  const text = html
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (text.length < minText)
    errors.push(
      `page has too little text (${text.length} chars, needs ${minText}+); write every section in depth`,
    );
  const ph = text.match(PLACEHOLDER) ?? css.match(PLACEHOLDER);
  if (ph)
    errors.push(
      `placeholder copy found: "${ph[0]}"; use real content from the sources`,
    );

  const s = sanitizeCss(css);
  css = s.css;
  if (s.removed.length)
    fixes.push(`css: removed ${s.removed.slice(0, 3).join(", ")}`);

  for (const name of require)
    if (!uiUsed.has(name))
      errors.push(`missing data-ui="${name}": this page must use the kit's ${name} component (see the kit docs), not static markup`);

  const jsErrors = checkJs(js);
  const total = html.length + css.length + js.length;
  if (total > PAGE_BUDGET)
    errors.push(`page is ${total} chars (max ${PAGE_BUDGET}); shorten it`);

  return {
    html: html.trim(),
    css: css.trim(),
    js: js.trim(),
    errors,
    jsErrors,
    warnings,
    fixes: [...new Set(fixes)],
  };
}

// Kit components a page must use, from its path, sections and features.
export function requiredUi(page: { path: string; features: string[]; sections: { type: string }[] }): string[] {
  const stem = page.path.replace(/\.html?$/, "");
  const feat = `${page.features.join(" ")} ${page.sections.map((x) => x.type).join(" ")}`.toLowerCase();
  const need = new Set<string>();
  if (/^(cart|basket|bag)$/.test(stem)) need.add("cart");
  if (/^checkout/.test(stem)) need.add("checkout");
  if (/^(shop|products|store|catalog|collection|listings)$/.test(stem)) need.add("products");
  if (/^product(-detail|-details|-page)?$/.test(stem)) need.add("product");
  if (/booking|reservation|appointment|book a table/.test(feat) || /^(booking|reservations?|appointments?)$/.test(stem)) need.add("booking");
  if (/pricing toggle|monthly\/yearly|yearly toggle|billing toggle/.test(feat)) need.add("pricing");
  if (/^contact/.test(stem) || /contact form|enquiry form|inquiry form/.test(feat)) need.add("form");
  if (/multi-step|stepper/.test(feat)) need.add("stepper");
  if (/\btabs\b/.test(feat)) need.add("tabs");
  if (/countdown/.test(feat)) need.add("countdown");
  return [...need];
}

/* ------------------------------------------------------------ self-check */

export function checkStudioValidate(): void {
  const ok = (cond: unknown, msg: string) => {
    if (!cond) throw new Error(`checkStudioValidate: ${msg}`);
  };
  const paths = [
    "index.html",
    "menu.html",
    "reservations.html",
    "contact.html",
  ];
  const long = "Real words about the restaurant and its food. ".repeat(6);
  const r = validatePage(
    {
      html: `<!doctype html><html><head><style>.x{color:red}</style></head><body>
<section data-fx="fade-up scene" data-fx-scene="blobby" id="a"><h1>Hi</h1><p onclick="x()">${long}</p></section>
<section id="a"><div><p>unclosed</section>
<a href="/booking">Book</a> <a href="menu">Menu</a> <a href="nowhere-page.html">X</a> <a href="#a">top</a> <a href="#zz">bad</a>
<a href="javascript:alert(1)">bad</a> <a href="https://x.com">ext</a>
<div data-ui="faq slider wibble"></div><button data-chat>💬</button><input name="email" placeholder="Email">
<img src="https://evil/x.png"><iframe src="https://evil"></iframe><section> </section>
<script>console.log(1)</script></body></html>`,
      css: "@import url(https://evil/x.css);.y{}",
      js: "",
    },
    paths,
  );
  ok(
    !/<(html|head|body|script|iframe|style)\b/i.test(r.html),
    "wrappers, script, style, iframe removed",
  );
  ok(
    r.css.includes(".x{color:red}") && !r.css.includes("evil"),
    "style moved, css sanitised",
  );
  ok(r.js.includes("console.log(1)"), "script moved to js");
  ok(
    r.html.includes('data-fx="reveal scene"') &&
      r.html.includes('data-fx-scene="blob"'),
    "fx alias + scene fixed",
  );
  ok(
    r.html.includes('data-ui="accordion carousel"'),
    "ui aliases mapped, unknown dropped",
  );
  ok(
    r.html.includes('href="reservations.html"') &&
      r.html.includes('href="menu.html"'),
    "links fixed by synonym/extension",
  );
  ok(
    !r.html.includes("nowhere-page") && !r.html.includes("javascript:"),
    "unknown and js links unlinked",
  );
  ok(
    r.html.includes('href="#a"') && r.html.includes('href="#"'),
    "anchors checked",
  );
  ok(r.html.includes('rel="noopener noreferrer"'), "external link hardened");
  ok(r.html.includes('id="a-2"'), "duplicate id renamed");
  ok(!/onclick/i.test(r.html), "inline handler removed");
  ok(
    r.html.includes('aria-label="Open chat"') &&
      r.html.includes('aria-label="Email"'),
    "a11y labels added",
  );
  ok(
    !r.html.includes("evil") && r.html.includes('alt=""'),
    "external src removed, alt added",
  );
  ok(
    (r.html.match(/<div\b/g) ?? []).length ===
      (r.html.match(/<\/div>/g) ?? []).length,
    "tags balanced",
  );
  ok(r.errors.length === 0, `no hard errors: ${r.errors.join("; ")}`);
  const bad = validatePage(
    {
      html: `<p>Lorem ipsum dolor</p>`,
      js: "fetch('/x'); eval('1'); window.parent.postMessage(1,'*')",
    },
    paths,
  );
  ok(
    bad.errors.some((e) => e.includes("placeholder")) &&
      bad.errors.some((e) => e.includes("too little text")),
    "placeholder + thin page errors",
  );
  ok(
    bad.jsErrors.some(
      (e) => e.includes("fetch") && e.includes("eval") && e.includes(".parent"),
    ),
    "blocked js APIs",
  );
  ok(
    validatePage(
      { html: long, js: "function(" },
      paths,
    ).jsErrors[0]?.startsWith("js syntax error"),
    "js syntax",
  );
  ok(
    validatePage(
      { html: long, js: "document.querySelector('a').textContent='x';" },
      paths,
    ).jsErrors.length === 0,
    "clean js passes",
  );
  ok(
    validatePage({ html: long + "x".repeat(PAGE_BUDGET) }, paths).errors.some(
      (e) => e.includes("max"),
    ),
    "size budget",
  );
  ok(
    validatePage({ html: long + '<form><div><label>Name<input type="text' }, paths).errors.some((e) => e.includes("cut off")),
    "truncated html detected",
  );
  ok(validatePage({ html: long }, paths, 2000).errors.some((e) => e.includes("needs 2000")), "minText");
  const parts = validatePage({ html: long + '<div data-ui="tabs"><div data-ui="tab-panel">A</div></div><div data-ui="progress"></div><div data-fx="accordion reveal"></div>' }, paths);
  ok(parts.html.includes('data-ui-tab-panel=""') && !parts.html.includes('data-ui="tab-panel"'), "part marker becomes attribute");
  ok(parts.html.includes('data-fx="progress"') && parts.html.includes('data-ui="accordion"') && parts.html.includes('data-fx="reveal"'), "fx/ui swapped into the right attribute");
  const req = validatePage({ html: long + '<div data-ui="products"></div>' }, paths, 200, ["products", "cart"]);
  ok(req.errors.length === 1 && req.errors[0].includes('"cart"'), "required kit components");
  ok(requiredUi({ path: "cart.html", features: [], sections: [] }).join() === "cart", "requiredUi cart");
  ok(requiredUi({ path: "reservations.html", features: ["booking form"], sections: [] }).includes("booking"), "requiredUi booking");
  const nav = validatePage({ html: long, js: "document.querySelector('form').addEventListener('submit',e=>{alert('x');window.location.href='index.html'})" }, paths);
  ok(nav.jsErrors.some((e) => e.includes("location") && e.includes("alert")) && nav.jsErrors.some((e) => e.includes("must not handle forms")), "navigation, alerts and form handling blocked");
  console.log("checkStudioValidate: ok");
}
