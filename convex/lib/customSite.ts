// Custom-mode sites: the model writes the real code (CSS, JS, every page).
// This module only normalises the plan, parses model output into files, and
// composes one servable HTML document per page. Pure (no Convex imports).

export const MAX_PAGES = 100;

export interface PlanPage {
  path: string;
  title: string;
  inNav: boolean;
  brief: string;
}
export interface CustomPlan {
  designBrief: string;
  lang: string;
  themeColor: string;
  chatGreeting: string;
  pages: PlanPage[];
}

const s = (v: unknown, max: number): string =>
  typeof v === "string" ? v.trim().slice(0, max) : "";
const obj = (v: unknown): Record<string, unknown> =>
  v && typeof v === "object" ? (v as Record<string, unknown>) : {};

// "Blog/Post 1.HTML" -> "post-1.html"
const fileName = (v: string): string =>
  (v.split(/[?#]/)[0].split("/").pop() || "")
    .replace(/\.html?$/i, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 50);

export function normCustomPlan(raw: unknown): CustomPlan {
  const o = obj(raw);
  const seen = new Set<string>();
  const pages: PlanPage[] = [];
  const list = Array.isArray(o.pages) ? o.pages.slice(0, MAX_PAGES) : [];
  for (const x of list) {
    const p = obj(x);
    const title = s(p.title, 120) || `Page ${pages.length + 1}`;
    let name = pages.length
      ? fileName(s(p.path, 120)) || fileName(title) || "page"
      : "index";
    if (name === "index" && pages.length) name = "home";
    while (seen.has(name)) name = `${name}-${pages.length + 1}`;
    seen.add(name);
    pages.push({
      path: `${name}.html`,
      title,
      inNav: p.inNav === true,
      brief: s(p.brief, 4000),
    });
  }
  if (!pages.length) {
    pages.push({ path: "index.html", title: "Home", inNav: true, brief: "" });
  }
  const hex = s(o.themeColor, 9);
  return {
    designBrief: s(o.designBrief, 6000),
    lang: /^[a-z]{2,3}(-[A-Za-z]{2,4})?$/.test(s(o.lang, 10))
      ? s(o.lang, 10)
      : "en",
    themeColor: /^#[0-9a-f]{6}$/i.test(hex) ? hex : "#22c55e",
    chatGreeting: s(o.chatGreeting, 240),
    pages,
  };
}

const stripFences = (t: string): string =>
  t
    .trim()
    .replace(/^```[\w-]*\s*\n/, "")
    .replace(/\n```\s*$/, "")
    .trim();

// Model output: parts introduced by marker lines like "=== styles.css ===".
export function parseShell(raw: string): {
  css: string;
  header: string;
  footer: string;
  js: string;
} {
  const parts: Record<string, string> = {};
  const marker = /^[ \t]*={3,}[ \t]*([\w.-]+)[ \t]*={3,}[ \t]*$/gm;
  const found = [...raw.matchAll(marker)];
  found.forEach((m, i) => {
    const end = i + 1 < found.length ? found[i + 1].index : raw.length;
    parts[m[1].toLowerCase()] = stripFences(
      raw.slice(m.index + m[0].length, end),
    );
  });
  return {
    css: parts["styles.css"] ?? "",
    header: parts["header.html"] ?? "",
    footer: parts["footer.html"] ?? "",
    js: parts["script.js"] ?? "",
  };
}

// A page comes back as the inner HTML of <main>. Models sometimes return a
// whole document anyway: keep its <style> blocks and the body's content.
export function pageFragment(raw: string): string {
  let t = stripFences(raw);
  const fence = t.match(/```(?:html)?\s*\n([\s\S]*?)\n```/i);
  if (fence && fence[1].length > t.length / 2) t = fence[1].trim();
  const body = t.match(/<body[^>]*>([\s\S]*?)(?:<\/body>|$)/i);
  if (body) {
    const head = t.slice(0, body.index);
    const styles = (head.match(/<style[\s\S]*?<\/style>/gi) || []).join("\n");
    t = `${styles}\n${body[1]}`.trim();
  }
  return t.replace(/<!doctype[^>]*>/gi, "").trim();
}

const esc = (t: string): string =>
  t
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

// The page runs in a sandboxed iframe with no origin, where touching
// localStorage throws. Generated apps use it all the time, so give them an
// in-memory one. shortcut: values reset on every page load; persist through
// the host (postMessage) if sites need storage that survives navigation.
const STORAGE_SHIM = `(function(){function mem(){var m={};return{getItem:function(k){return Object.prototype.hasOwnProperty.call(m,k)?m[k]:null},setItem:function(k,v){m[k]=String(v)},removeItem:function(k){delete m[k]},clear:function(){m={}},key:function(i){return Object.keys(m)[i]||null},get length(){return Object.keys(m).length}}}
['localStorage','sessionStorage'].forEach(function(n){try{window[n].getItem('x')}catch(e){try{Object.defineProperty(window,n,{value:mem(),configurable:true})}catch(_){}}})})();`;

// Host bridge: page links ask the host to load another file, data-chat opens
// the assistant, #anchors scroll in place (hash navigation is unreliable in a
// srcdoc iframe), and unhandled form submits never navigate the frame away.
// bgFix: if html AND body both paint a background, body's covers z-index:-1
// layers (typical fixed 3D canvas); dropping html's lets body's fill the viewport.
const bridge = (path: string): string =>
  `(function(){var cur=${JSON.stringify(path)};
function page(h){var f=h.split(/[?#]/)[0].replace(/\\/+$/,'').split('/').pop();return f?f.replace(/\\.html?$/i,'').toLowerCase()+'.html':'index.html'}
function ext(h){return /^[a-z][a-z0-9+.-]*:/i.test(h)||h.slice(0,2)==='//'}
[].forEach.call(document.querySelectorAll('a[href]'),function(a){var h=a.getAttribute('href')||'';if(h&&h.charAt(0)!=='#'&&!ext(h)&&page(h)===cur&&!/brand|logo/i.test(a.className)){a.classList.add('active');a.setAttribute('aria-current','page')}});
document.addEventListener('click',function(e){var a=e.target&&e.target.closest?e.target.closest('a[href],[data-chat]'):null;if(!a)return;
if(a.hasAttribute('data-chat')){e.preventDefault();parent.postMessage({type:'zyntral:open-chat',question:a.getAttribute('data-q')||''},'*');return}
var h=a.getAttribute('href')||'';
if(h.charAt(0)==='#'||h===''){e.preventDefault();var t=h.length>1&&document.getElementById(h.slice(1));if(t)t.scrollIntoView({behavior:'smooth'})}
else if(/^(https?:|mailto:|tel:)/i.test(h)||h.slice(0,2)==='//'){a.target='_blank';a.rel='noopener noreferrer'}
else if(ext(h)){e.preventDefault()}
else{e.preventDefault();var p=page(h);if(p===cur){window.scrollTo(0,0);return}var go=function(){parent.postMessage({type:'zyntral:nav',path:p},'*')};if(window.ZFX&&ZFX.leave){try{ZFX.leave(go)}catch(_){go()}}else go()}});
document.addEventListener('submit',function(e){if(!e.defaultPrevented)e.preventDefault()});
function bgFix(){var d=document.documentElement,b=document.body;if(!b)return;function op(s){return s.backgroundImage!=='none'||!/^(transparent|rgba\\(0, 0, 0, 0\\))$/.test(s.backgroundColor)}
if(!op(getComputedStyle(d))||!op(getComputedStyle(b)))return;
if([].some.call(b.querySelectorAll('*'),function(el){return parseInt(getComputedStyle(el).zIndex,10)<0}))d.style.background='none'}
document.addEventListener('DOMContentLoaded',bgFix);window.addEventListener('load',bgFix);})();`;

const FALLBACK_CSS = `*{box-sizing:border-box}body{margin:0;font-family:system-ui,-apple-system,"Segoe UI",sans-serif;line-height:1.6;color:#111827;background:#fff}main{max-width:1100px;margin:0 auto;padding:32px 20px}a{color:#2563eb}`;

export function composePage(o: {
  name: string;
  lang: string;
  title: string;
  path: string;
  css: string;
  header: string;
  footer: string;
  js: string;
  body: string;
}): string {
  // Inline code must not be able to close its own tag early.
  const css = (o.css || FALLBACK_CSS).replace(/<\/style/gi, "<\\/style");
  const js = o.js.replace(/<\/script/gi, "<\\/script");
  const main = /<main[\s>]/i.test(o.body) ? o.body : `<main>${o.body}</main>`;
  return (
    `<!doctype html><html lang="${esc(o.lang)}"><head><meta charset="utf-8">` +
    `<meta name="viewport" content="width=device-width,initial-scale=1">` +
    `<title>${esc(o.title)}${o.title === o.name ? "" : ` — ${esc(o.name)}`}</title>` +
    `<script>${STORAGE_SHIM}</script><style>${css}</style></head><body>` +
    `${o.header}\n${main}\n${o.footer}` +
    `<script>${js}</script><script>${bridge(o.path)}</script></body></html>`
  );
}

// Studio pages: same shell plus the tested kits. "__ZKIT__/" is swapped by the
// host for the app's own studio-kit/ URL; "{}/*ZSTATE*/" for the visitor's
// cart/theme/... state carried between pages.
export function composeStudioPage(o: {
  name: string;
  lang: string;
  scheme: string;
  title: string;
  path: string;
  fontsHref: string;
  css: string;
  header: string;
  footer: string;
  js: string;
  body: string;
  fx: Record<string, unknown>;
  ui: Record<string, unknown>;
}): string {
  const css = o.css.replace(/<\/style/gi, "<\\/style");
  const json = (v: unknown) => JSON.stringify(v).replace(/</g, "\\u003c");
  // A broken page script must never take the kits or the bridge down with it.
  const js = o.js.trim()
    ? `try{${o.js.replace(/<\/script/gi, "<\\/script")}\n}catch(e){parent.postMessage({type:'zyntral:error',message:String(e&&e.message||e).slice(0,300)},'*')}`
    : "";
  const main = /<main[\s>]/i.test(o.body)
    ? o.body
    : `<main id="main">${o.body}</main>`;
  return (
    `<!doctype html><html lang="${esc(o.lang)}" data-theme="${esc(o.scheme)}"><head><meta charset="utf-8">` +
    `<meta name="viewport" content="width=device-width,initial-scale=1">` +
    `<title>${esc(o.title)}${o.title === o.name ? "" : ` — ${esc(o.name)}`}</title>` +
    `<script>${STORAGE_SHIM}window.__ZSTATE={}/*ZSTATE*/;window.ZFX_CONFIG=${json(o.fx)};window.ZUI_CONFIG=${json(o.ui)};` +
    `window.addEventListener('error',function(e){parent.postMessage({type:'zyntral:error',message:String(e.message||'error').slice(0,300)},'*')});</script>` +
    `<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link rel="stylesheet" href="${esc(o.fontsHref)}">` +
    `<link rel="stylesheet" href="__ZKIT__/zyntral-fx.css"><link rel="stylesheet" href="__ZKIT__/zyntral-ui.css">` +
    `<style>${css}</style></head><body>` +
    `<a class="zui-skip" href="#main">Skip to content</a>${o.header}\n${main}\n${o.footer}` +
    `<script src="__ZKIT__/zyntral-fx.js"></script><script src="__ZKIT__/zyntral-ui.js"></script>` +
    `<script>${js}</script><script>${bridge(o.path)}</script></body></html>`
  );
}

// Self-check (throws on failure). Run from the project root:
//   node -e "import('./convex/lib/customSite.ts').then(m=>m.checkCustomSite())"
export function checkCustomSite(): void {
  const plan = normCustomPlan({
    themeColor: "red",
    pages: [
      { path: "whatever.html", title: "Home" },
      { path: "Blog/Post 1.HTML", title: "Post", inNav: true, brief: "b" },
      { path: "post-1.html", title: "Dup" },
      { path: "index.html", title: "Second index" },
      ...Array.from({ length: 150 }, (_, i) => ({ title: `Extra ${i}` })),
    ],
  });
  const paths = plan.pages.map((p) => p.path);
  if (paths[0] !== "index.html") throw new Error("first page is index.html");
  if (paths[1] !== "post-1.html") throw new Error("path is flattened");
  if (new Set(paths).size !== paths.length) throw new Error("unique paths");
  if (paths.length !== MAX_PAGES) throw new Error("page cap");
  if (plan.themeColor !== "#22c55e") throw new Error("bad colour falls back");
  if (normCustomPlan(null).pages.length !== 1) throw new Error("empty plan");

  const shell = parseShell(
    "Sure!\n=== styles.css ===\n```css\nbody{color:red}\n```\n=== header.html ===\n<header>h</header>\n===script.js===\nconsole.log(1)\n",
  );
  if (shell.css !== "body{color:red}") throw new Error("css part");
  if (shell.header !== "<header>h</header>") throw new Error("header part");
  if (shell.js !== "console.log(1)" || shell.footer !== "")
    throw new Error("js/footer part");

  const frag = pageFragment(
    "```html\n<!doctype html><html><head><style>.a{}</style></head><body><h1>Hi</h1></body></html>\n```",
  );
  if (frag !== "<style>.a{}</style>\n<h1>Hi</h1>") throw new Error("fragment");
  if (pageFragment("<section>x</section>") !== "<section>x</section>")
    throw new Error("plain fragment unchanged");

  const html = composePage({
    name: "Site",
    lang: "en",
    title: 'A "b" <c>',
    path: "about.html",
    css: "a{}</style><script>alert(1)</script>",
    header: "<header></header>",
    footer: "",
    js: "var x='</script><b>'",
    body: "<h1>About</h1>",
  });
  if (!html.startsWith("<!doctype html>") || !html.endsWith("</html>"))
    throw new Error("full document");
  if (!html.includes("<main><h1>About</h1></main>")) throw new Error("main");
  if (html.includes("</style><script>alert") || html.includes("'</script><b>"))
    throw new Error("inline code must not break out of its tag");
  if (!html.includes("&lt;c&gt;")) throw new Error("title escaped");
  if (!html.includes('var cur="about.html"')) throw new Error("bridge path");
}
