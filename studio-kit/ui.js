// Zyntral Interaction Kit: working components driven by data-ui attributes.
// Bundled to public/studio-kit/zyntral-ui.js (IIFE) by scripts/build-kit.mjs.
// Runs inside an opaque-origin sandbox: no network, state lives in memory and
// is handed to the host page with postMessage so it survives page changes.

const VERSION = "1.0.0";
const cfg = Object.assign(
  {
    pages: [],
    current: "index.html",
    search: [],
    currency: "₹",
    lang: "en",
    contact: {},
  },
  window.ZUI_CONFIG || {},
);
const state = Object.assign({ cart: [], wishlist: [] }, window.__ZSTATE || {});
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
const lang = ["gu", "hi"].includes(cfg.lang) ? cfg.lang : "en";

const T = {
  en: {
    required: "This field is required.",
    email: "Please enter a valid email address.",
    tel: "Please enter a valid phone number.",
    min: "Please enter at least {n} characters.",
    pattern: "Please use the requested format.",
    choose: "Please choose an option.",
    date: "Please pick a date.",
    slot: "Please pick a time slot.",
    closed: "We are closed on that day.",
    thanks: "Thank you!",
    demo: "Demo site: this form did not send anything. Please contact us directly:",
    chat: "Ask on chat",
    again: "Back to the form",
    email_us: "Email",
    call: "Call",
    whatsapp: "WhatsApp",
    added: "Added to cart",
    removed: "Removed",
    empty: "Your cart is empty.",
    total: "Total",
    remove: "Remove",
    checkout: "Checkout",
    noMatch: "Nothing matches your search.",
    order: "Order placed (demo). No payment was taken.",
    orderNo: "Order number",
    authDemo: "Demo only: this site has no real accounts.",
    subscribed: "You're on the list!",
    booked: "Booking request noted",
    results: "results",
    search: "Search this site",
    days: "days",
    hours: "hours",
    minutes: "min",
    seconds: "sec",
    started: "It has started!",
    accept: "Accept",
    decline: "Decline",
    maps: "Open in Google Maps",
    close: "Close",
    prev: "Previous",
    next: "Next",
    menu: "Menu",
    top: "Back to top",
    wish: "Saved to wishlist",
  },
  gu: {
    required: "આ ફીલ્ડ ભરવું જરૂરી છે.",
    email: "કૃપા કરીને સાચો ઇમેઇલ લખો.",
    tel: "કૃપા કરીને સાચો ફોન નંબર લખો.",
    min: "ઓછામાં ઓછા {n} અક્ષર લખો.",
    pattern: "કૃપા કરીને માંગેલા ફોર્મેટમાં લખો.",
    choose: "કૃપા કરીને એક વિકલ્પ પસંદ કરો.",
    date: "કૃપા કરીને તારીખ પસંદ કરો.",
    slot: "કૃપા કરીને સમય પસંદ કરો.",
    closed: "એ દિવસે અમે બંધ છીએ.",
    thanks: "આભાર!",
    demo: "આ ડેમો સાઇટ છે: આ ફોર્મ કંઈ મોકલતું નથી. કૃપા કરીને સીધો સંપર્ક કરો:",
    chat: "ચેટમાં પૂછો",
    again: "ફોર્મ પર પાછા જાઓ",
    email_us: "ઇમેઇલ",
    call: "ફોન",
    whatsapp: "WhatsApp",
    added: "કાર્ટમાં ઉમેર્યું",
    removed: "કાઢી નાખ્યું",
    empty: "તમારું કાર્ટ ખાલી છે.",
    total: "કુલ",
    remove: "કાઢો",
    checkout: "ચેકઆઉટ",
    noMatch: "કંઈ મળ્યું નહીં.",
    order: "ઓર્ડર નોંધાયો (ડેમો). કોઈ પેમેન્ટ લેવાયું નથી.",
    orderNo: "ઓર્ડર નંબર",
    authDemo: "ફક્ત ડેમો: આ સાઇટ પર સાચા એકાઉન્ટ નથી.",
    subscribed: "તમે લિસ્ટમાં જોડાઈ ગયા!",
    booked: "બુકિંગ વિનંતી નોંધાઈ",
    results: "પરિણામ",
    search: "સાઇટમાં શોધો",
    days: "દિવસ",
    hours: "કલાક",
    minutes: "મિનિટ",
    seconds: "સેકન્ડ",
    started: "શરૂ થઈ ગયું!",
    accept: "સ્વીકારો",
    decline: "નકારો",
    maps: "Google Maps માં ખોલો",
    close: "બંધ કરો",
    prev: "પાછળ",
    next: "આગળ",
    menu: "મેનુ",
    top: "ઉપર જાઓ",
    wish: "વિશલિસ્ટમાં સાચવ્યું",
  },
  hi: {
    required: "यह फ़ील्ड ज़रूरी है।",
    email: "कृपया सही ईमेल लिखें।",
    tel: "कृपया सही फ़ोन नंबर लिखें।",
    min: "कम से कम {n} अक्षर लिखें।",
    pattern: "कृपया माँगे गए फ़ॉर्मेट में लिखें।",
    choose: "कृपया एक विकल्प चुनें।",
    date: "कृपया तारीख चुनें।",
    slot: "कृपया समय चुनें।",
    closed: "उस दिन हम बंद रहते हैं।",
    thanks: "धन्यवाद!",
    demo: "यह डेमो साइट है: यह फ़ॉर्म कुछ नहीं भेजता। कृपया सीधे संपर्क करें:",
    chat: "चैट में पूछें",
    again: "फ़ॉर्म पर वापस",
    email_us: "ईमेल",
    call: "कॉल",
    whatsapp: "WhatsApp",
    added: "कार्ट में जोड़ा",
    removed: "हटाया गया",
    empty: "आपका कार्ट खाली है।",
    total: "कुल",
    remove: "हटाएँ",
    checkout: "चेकआउट",
    noMatch: "कुछ नहीं मिला।",
    order: "ऑर्डर दर्ज (डेमो)। कोई भुगतान नहीं लिया गया।",
    orderNo: "ऑर्डर नंबर",
    authDemo: "केवल डेमो: इस साइट पर असली अकाउंट नहीं हैं।",
    subscribed: "आप लिस्ट में जुड़ गए!",
    booked: "बुकिंग अनुरोध दर्ज",
    results: "परिणाम",
    search: "साइट में खोजें",
    days: "दिन",
    hours: "घंटे",
    minutes: "मिनट",
    seconds: "सेकंड",
    started: "शुरू हो गया!",
    accept: "स्वीकार करें",
    decline: "अस्वीकार करें",
    maps: "Google Maps में खोलें",
    close: "बंद करें",
    prev: "पिछला",
    next: "अगला",
    menu: "मेनू",
    top: "ऊपर जाएँ",
    wish: "विशलिस्ट में सहेजा",
  },
}[lang];

const esc = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
let uidN = 0;
const uid = (p) => `zui-${p}-${++uidN}`;
const $$ = (sel, scope = document) => [...scope.querySelectorAll(sel)];
const num = (v) => {
  const n = parseFloat(String(v ?? "").replace(/[^\d.-]/g, ""));
  return isFinite(n) ? n : 0;
};
function money(n, currency = cfg.currency) {
  const inr = currency === "₹" || currency === "Rs" || currency === "INR";
  return (
    currency +
    new Intl.NumberFormat(inr ? "en-IN" : "en-US", {
      maximumFractionDigits: 2,
    }).format(n)
  );
}
function save(key, value) {
  state[key] = value;
  try {
    if (window.parent !== window)
      window.parent.postMessage(
        { type: "zyntral:state", key, value: JSON.stringify(value) },
        "*",
      );
  } catch {
    /* ignore */
  }
}
function report(err, where) {
  const message = `[zyntral-ui] ${where}: ${err && err.message ? err.message : err}`;
  console.warn(message);
  try {
    if (window.parent !== window)
      window.parent.postMessage(
        { type: "zyntral:error", message: message.slice(0, 300) },
        "*",
      );
  } catch {
    /* ignore */
  }
}
function opts(el) {
  const o = {};
  for (const [k, v] of Object.entries(el.dataset)) {
    if (!k.startsWith("ui") || k === "ui") continue;
    const key = k.slice(2, 3).toLowerCase() + k.slice(3);
    o[key] = v === "true" ? true : v === "false" ? false : v;
  }
  return o;
}
let toastEl;
function toast(msg) {
  if (!toastEl) {
    toastEl = document.createElement("div");
    toastEl.className = "zui-toast";
    toastEl.setAttribute("role", "status");
    document.body.append(toastEl);
  }
  toastEl.textContent = msg;
  toastEl.classList.add("is-on");
  clearTimeout(toast.t);
  toast.t = setTimeout(() => toastEl.classList.remove("is-on"), 2200);
}
function scrollTop() {
  const l = window.ZFX && window.ZFX.lenis;
  if (l) l.scrollTo(0);
  else window.scrollTo({ top: 0, behavior: reduced ? "auto" : "smooth" });
}

const UI = {};

/* ---------------------------------------------------------- navigation */

UI.header = (el, o) => {
  if (o.variant === "transparent") el.classList.add("is-transparent");
  const on = () => el.classList.toggle("is-scrolled", scrollY > 10);
  on();
  addEventListener("scroll", on, { passive: true });
  document.documentElement.style.setProperty(
    "--zui-header-h",
    `${el.offsetHeight || 64}px`,
  );
};

UI.nav = (el) => {
  const btn = el.querySelector("[data-ui-menu-button]");
  const menu = el.querySelector("[data-ui-menu]");
  if (!btn || !menu) return;
  menu.id = menu.id || uid("menu");
  btn.setAttribute("aria-controls", menu.id);
  btn.setAttribute("aria-expanded", "false");
  if (!btn.getAttribute("aria-label") && !btn.textContent.trim())
    btn.setAttribute("aria-label", T.menu);
  const set = (open) => {
    el.classList.toggle("is-open", open);
    menu.classList.toggle("is-open", open);
    btn.setAttribute("aria-expanded", String(open));
    document.documentElement.classList.toggle("zui-menu-open", open);
  };
  btn.addEventListener("click", () => set(!menu.classList.contains("is-open")));
  menu.addEventListener("click", (e) => e.target.closest("a") && set(false));
  addEventListener("keydown", (e) => e.key === "Escape" && set(false));
  matchMedia("(min-width: 900px)").addEventListener(
    "change",
    (e) => e.matches && set(false),
  );
};

UI.mega = (el) => {
  const panel = el.querySelector("[data-ui-mega-panel]");
  const trig = el.querySelector("button, a");
  if (!panel || !trig) return;
  panel.id = panel.id || uid("mega");
  trig.setAttribute("aria-controls", panel.id);
  trig.setAttribute("aria-expanded", "false");
  const set = (open) => {
    el.classList.toggle("is-open", open);
    trig.setAttribute("aria-expanded", String(open));
  };
  el.addEventListener("mouseenter", () => set(true));
  el.addEventListener("mouseleave", () => set(false));
  el.addEventListener("focusin", () => set(true));
  el.addEventListener(
    "focusout",
    (e) => !el.contains(e.relatedTarget) && set(false),
  );
  if (trig.tagName === "BUTTON")
    trig.addEventListener("click", () =>
      set(!el.classList.contains("is-open")),
    );
  el.addEventListener(
    "keydown",
    (e) => e.key === "Escape" && (set(false), trig.focus()),
  );
};

UI.breadcrumb = (el) => {
  el.setAttribute("aria-label", el.getAttribute("aria-label") || "Breadcrumb");
  if (el.children.length) return;
  const home = cfg.pages.find((p) => p.path === "index.html");
  const cur = cfg.pages.find((p) => p.path === cfg.current);
  el.innerHTML =
    `<ol class="zui-crumbs"><li><a href="index.html">${esc(home ? home.title : "Home")}</a></li>` +
    (cfg.current !== "index.html"
      ? `<li aria-current="page">${esc(cur ? cur.title : document.title)}</li>`
      : "") +
    `</ol>`;
};

UI["back-to-top"] = (el) => {
  if (!el.getAttribute("aria-label") && !el.textContent.trim())
    el.setAttribute("aria-label", T.top);
  if (!el.textContent.trim()) el.textContent = "↑";
  el.classList.add("zui-backtop");
  const on = () => el.classList.toggle("is-on", scrollY > 600);
  on();
  addEventListener("scroll", on, { passive: true });
  el.addEventListener("click", (e) => {
    e.preventDefault();
    scrollTop();
  });
};

/* -------------------------------------------------------------- dialogs */

let lastFocus = null;
function dialog(el, kind) {
  el.classList.add(`zui-${kind}`);
  el.setAttribute("role", "dialog");
  el.setAttribute("aria-modal", "true");
  el.setAttribute("data-lenis-prevent", "");
  el.hidden = true;
  if (!el.querySelector(":scope > .zui-panel")) {
    const panel = document.createElement("div");
    panel.className = "zui-panel";
    while (el.firstChild) panel.append(el.firstChild);
    el.append(panel);
  }
  const panel = el.querySelector(":scope > .zui-panel");
  if (!panel.querySelector("[data-ui-close]")) {
    const x = document.createElement("button");
    x.type = "button";
    x.className = "zui-x";
    x.setAttribute("data-ui-close", "");
    x.setAttribute("aria-label", T.close);
    x.textContent = "×";
    panel.prepend(x);
  }
  el.addEventListener("click", (e) => {
    if (e.target === el || e.target.closest("[data-ui-close]")) closeDialog(el);
  });
}
function openDialog(el) {
  if (!el) return;
  lastFocus = document.activeElement;
  el.hidden = false;
  void el.offsetWidth; // apply the closed styles first so the open transition runs
  el.classList.add("is-open");
  document.documentElement.classList.add("zui-lock");
  const f =
    el.querySelector("input, select, textarea, button:not(.zui-x), a[href]") ||
    el.querySelector(".zui-x");
  if (f) setTimeout(() => f.focus(), 30);
}
function closeDialog(el) {
  el.classList.remove("is-open");
  setTimeout(() => (el.hidden = true), 220);
  if (!$$(".zui-modal.is-open, .zui-drawer.is-open").length)
    document.documentElement.classList.remove("zui-lock");
  if (lastFocus && lastFocus.focus) lastFocus.focus();
}
UI.modal = (el) => dialog(el, "modal");
UI.drawer = (el, o) => {
  dialog(el, "drawer");
  if (o.side === "left") el.classList.add("zui-left");
};

UI.lightbox = (el) => {
  const items = $$("[data-ui-item]", el).length
    ? $$("[data-ui-item]", el)
    : [...el.children];
  if (!items.length) return;
  const box = document.createElement("div");
  box.className = "zui-lightbox-view";
  box.innerHTML = `<div class="zui-lb-stage"></div><p class="zui-lb-cap"></p><button type="button" class="zui-lb-prev" aria-label="${esc(T.prev)}">‹</button><button type="button" class="zui-lb-next" aria-label="${esc(T.next)}">›</button>`;
  document.body.append(box);
  dialog(box, "modal");
  const stage = box.querySelector(".zui-lb-stage");
  const cap = box.querySelector(".zui-lb-cap");
  let i = 0;
  const show = (n) => {
    i = (n + items.length) % items.length;
    const clone = items[i].cloneNode(true);
    clone.removeAttribute("id");
    clone.querySelectorAll("[id]").forEach((n2) => n2.removeAttribute("id"));
    stage.replaceChildren(clone);
    cap.textContent =
      items[i].dataset.caption || items[i].getAttribute("aria-label") || "";
  };
  items.forEach((it, n) => {
    it.classList.add("zui-lb-item");
    it.tabIndex = 0;
    it.setAttribute("role", "button");
    const go = () => (show(n), openDialog(box));
    it.addEventListener("click", go);
    it.addEventListener(
      "keydown",
      (e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), go()),
    );
  });
  box
    .querySelector(".zui-lb-prev")
    .addEventListener("click", () => show(i - 1));
  box
    .querySelector(".zui-lb-next")
    .addEventListener("click", () => show(i + 1));
  box.addEventListener("keydown", (e) => {
    if (e.key === "ArrowLeft") show(i - 1);
    if (e.key === "ArrowRight") show(i + 1);
  });
};

/* -------------------------------------------------------------- content */

UI.tabs = (el) => {
  const tabs = $$("[data-ui-tab]", el);
  const panels = $$("[data-ui-tab-panel]", el);
  if (!tabs.length) return;
  tabs[0].parentElement.setAttribute("role", "tablist");
  const sel = (i) =>
    tabs.forEach((t, j) => {
      const on = i === j;
      t.setAttribute("aria-selected", String(on));
      t.tabIndex = on ? 0 : -1;
      t.classList.toggle("is-active", on);
      if (panels[j]) {
        panels[j].hidden = !on;
        panels[j].classList.toggle("is-active", on);
      }
    });
  tabs.forEach((t, i) => {
    t.setAttribute("role", "tab");
    if (t.tagName === "BUTTON") t.type = "button";
    const p = panels[i];
    if (p) {
      p.setAttribute("role", "tabpanel");
      p.id = p.id || uid("panel");
      t.setAttribute("aria-controls", p.id);
    }
    t.addEventListener("click", (e) => (e.preventDefault(), sel(i)));
    t.addEventListener("keydown", (e) => {
      if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
      const n =
        (i + (e.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length;
      sel(n);
      tabs[n].focus();
    });
  });
  sel(
    Math.max(
      0,
      tabs.findIndex((t) => t.classList.contains("is-active")),
    ),
  );
};

UI.accordion = (el, o) => {
  const items = $$("details", el);
  el.classList.add("zui-accordion");
  if (o.multiple) return;
  items.forEach((d) =>
    d.addEventListener(
      "toggle",
      () => d.open && items.forEach((x) => x !== d && (x.open = false)),
    ),
  );
};

function slider(el, o, onChange) {
  let track = el.querySelector("[data-ui-track]");
  if (!track) {
    track = document.createElement("div");
    while (el.firstChild) track.append(el.firstChild);
    el.append(track);
  }
  track.classList.add("zui-track");
  const slides = [...track.children];
  if (o.perView) el.style.setProperty("--zui-per-view", o.perView);
  const ctr = document.createElement("div");
  ctr.className = "zui-controls";
  ctr.innerHTML = `<button type="button" class="zui-prev" aria-label="${esc(T.prev)}">‹</button><div class="zui-dots"></div><button type="button" class="zui-next" aria-label="${esc(T.next)}">›</button>`;
  el.append(ctr);
  const dots = slides.map((_, n) => {
    const d = document.createElement("button");
    d.type = "button";
    d.className = "zui-dot";
    d.setAttribute("aria-label", `${n + 1} / ${slides.length}`);
    ctr.querySelector(".zui-dots").append(d);
    return d;
  });
  let i = 0;
  const mark = () =>
    dots.forEach((d, n) => d.setAttribute("aria-current", String(n === i)));
  const go = (n) => {
    i = (n + slides.length) % slides.length;
    onChange
      ? onChange(i, slides)
      : track.scrollTo({
          left: slides[i].offsetLeft,
          behavior: reduced ? "auto" : "smooth",
        });
    mark();
  };
  ctr.querySelector(".zui-prev").addEventListener("click", () => go(i - 1));
  ctr.querySelector(".zui-next").addEventListener("click", () => go(i + 1));
  dots.forEach((d, n) => d.addEventListener("click", () => go(n)));
  if (!onChange)
    track.addEventListener(
      "scroll",
      () => {
        let best = 0;
        slides.forEach(
          (s, n) =>
            Math.abs(s.offsetLeft - track.scrollLeft) <
              Math.abs(slides[best].offsetLeft - track.scrollLeft) &&
            (best = n),
        );
        if (best !== i) {
          i = best;
          mark();
        }
      },
      { passive: true },
    );
  const every = num(o.autoplay || o.interval);
  if (every >= 1500 && !reduced) {
    let paused = false;
    el.addEventListener("mouseenter", () => (paused = true));
    el.addEventListener("mouseleave", () => (paused = false));
    el.addEventListener("focusin", () => (paused = true));
    el.addEventListener("focusout", () => (paused = false));
    setInterval(() => !paused && !document.hidden && go(i + 1), every);
  }
  go(0);
  return { go, slides };
}

UI.carousel = (el, o) => {
  el.classList.add("zui-carousel");
  el.setAttribute("aria-roledescription", "carousel");
  if (el.children.length < 2 && !el.querySelector("[data-ui-track]")) return;
  slider(el, o);
};

UI.rotator = (el, o) => {
  el.classList.add("zui-rotator");
  if (el.children.length < 2) return;
  el.setAttribute("aria-live", "polite");
  slider(el, { autoplay: o.interval || 6000, ...o }, (i, slides) =>
    slides.forEach((s, n) => {
      s.hidden = n !== i;
      s.classList.toggle("is-active", n === i);
    }),
  );
};

UI.timeline = (el) => {
  el.classList.add("zui-timeline");
  const items = $$("[data-ui-item]", el).length
    ? $$("[data-ui-item]", el)
    : [...el.children];
  const io = new IntersectionObserver(
    (es) =>
      es.forEach(
        (e) => e.isIntersecting && e.target.classList.add("is-visible"),
      ),
    { threshold: 0.2 },
  );
  items.forEach((it) => io.observe(it));
};

UI.compare = (el, o) => {
  el.classList.add("zui-compare");
  const table = el.tagName === "TABLE" ? el : el.querySelector("table");
  if (!table) return;
  if (!table.parentElement.classList.contains("zui-scroll")) {
    const wrap = document.createElement("div");
    wrap.className = "zui-scroll";
    table.replaceWith(wrap);
    wrap.append(table);
  }
  const hi = num(o.highlight);
  table.addEventListener("pointerover", (e) => {
    const cell = e.target.closest("td,th");
    if (!cell) return;
    const idx = cell.cellIndex;
    $$("td,th", table).forEach((c) =>
      c.classList.toggle("is-col", c.cellIndex === idx && idx > 0),
    );
  });
  table.addEventListener("pointerleave", () =>
    $$(".is-col", table).forEach((c) => c.classList.remove("is-col")),
  );
  if (hi)
    $$("tr", table).forEach(
      (r) => r.cells[hi] && r.cells[hi].classList.add("is-highlight"),
    );
};

UI.stepper = (el) => {
  const steps = $$("[data-ui-step]", el);
  if (!steps.length) return;
  const bar = document.createElement("ol");
  bar.className = "zui-steps";
  bar.innerHTML = steps
    .map(
      (s, n) => `<li><span>${n + 1}</span>${esc(s.dataset.title || "")}</li>`,
    )
    .join("");
  steps[0].before(bar);
  let i = 0;
  const show = (n) => {
    i = n;
    steps.forEach((s, j) => (s.hidden = j !== n));
    [...bar.children].forEach((li, j) => {
      li.classList.toggle("is-done", j < n);
      li.classList.toggle("is-current", j === n);
    });
    $$("[data-ui-prev]", el).forEach((b) => (b.disabled = n === 0));
    $$("[data-ui-next]", el).forEach(
      (b) => (b.hidden = n === steps.length - 1),
    );
    $$('[type="submit"]', el).forEach(
      (b) => (b.hidden = n !== steps.length - 1),
    );
  };
  el.addEventListener("click", (e) => {
    if (e.target.closest("[data-ui-next]")) {
      e.preventDefault();
      if (validate(steps[i])) show(Math.min(i + 1, steps.length - 1));
    } else if (e.target.closest("[data-ui-prev]")) {
      e.preventDefault();
      show(Math.max(i - 1, 0));
    }
  });
  el.zuiStepper = {
    show,
    steps,
    get index() {
      return i;
    },
  };
  show(0);
};

/* ---------------------------------------------------------------- forms */

function fieldError(f) {
  const v = (f.value || "").trim();
  if (f.disabled || (f.type === "hidden" && !f.required)) return "";
  if (f.type === "checkbox" || f.type === "radio") {
    if (!f.required) return "";
    const group = f.name
      ? $$(`[name="${CSS.escape(f.name)}"]`, f.form || document)
      : [f];
    return group.some((g) => g.checked) ? "" : T.choose;
  }
  if (f.required && !v)
    return f.tagName === "SELECT"
      ? T.choose
      : f.type === "date"
        ? T.date
        : f.dataset.uiSlotInput
          ? T.slot
          : T.required;
  if (!v) return "";
  if (f.type === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v))
    return T.email;
  if (f.type === "tel" && !/^[+\d][\d\s()-]{6,}$/.test(v)) return T.tel;
  const min = num(f.getAttribute("minlength"));
  if (min && v.length < min) return T.min.replace("{n}", String(min));
  if (f.pattern) {
    try {
      if (!new RegExp(`^(?:${f.pattern})$`).test(v))
        return f.title || T.pattern;
    } catch {
      /* bad pattern from the page: ignore */
    }
  }
  if (f.dataset.uiError) return f.dataset.uiError;
  return "";
}
function showError(f, msg) {
  const holder =
    f.type === "radio" || f.type === "checkbox"
      ? f.closest("fieldset, [role=radiogroup], label") || f
      : f;
  let err =
    holder.nextElementSibling &&
    holder.nextElementSibling.classList.contains("zui-error")
      ? holder.nextElementSibling
      : null;
  if (msg && !err) {
    err = document.createElement("p");
    err.className = "zui-error";
    err.id = uid("err");
    holder.after(err);
  }
  if (err) {
    err.textContent = msg;
    err.hidden = !msg;
    if (msg) f.setAttribute("aria-describedby", err.id);
  }
  f.setAttribute("aria-invalid", msg ? "true" : "false");
}
function validate(scope) {
  let first = null;
  const seen = new Set();
  $$("input, select, textarea", scope).forEach((f) => {
    if (f.type === "radio" && f.name) {
      if (seen.has(f.name)) return;
      seen.add(f.name);
    }
    // Fields in a hidden stepper step still count; other hidden fields don't.
    if (
      f.closest("[hidden]") &&
      !f.dataset.uiSlotInput &&
      !f.closest("[data-ui-step]")
    )
      return;
    const msg = fieldError(f);
    showError(f, msg);
    if (msg && !first) first = f;
  });
  if (first) {
    const visible =
      first.type === "hidden"
        ? first.closest("[data-ui~=booking]")?.querySelector(".zui-slot")
        : first;
    if (visible && visible.focus) visible.focus();
  }
  return !first;
}
function contactLinks(o) {
  const c = Object.assign({}, cfg.contact, {
    email: o.email || cfg.contact.email,
    phone: o.phone || cfg.contact.phone,
    whatsapp: o.whatsapp || cfg.contact.whatsapp,
  });
  const links = [];
  if (c.email)
    links.push(
      `<a class="zui-btn" href="mailto:${esc(c.email)}">✉️ ${esc(T.email_us)}</a>`,
    );
  if (c.phone)
    links.push(
      `<a class="zui-btn" href="tel:${esc(String(c.phone).replace(/[^\d+]/g, ""))}">📞 ${esc(T.call)}</a>`,
    );
  if (c.whatsapp)
    links.push(
      `<a class="zui-btn" href="https://wa.me/${esc(String(c.whatsapp).replace(/\D/g, ""))}">💬 ${esc(T.whatsapp)}</a>`,
    );
  links.push(
    `<button type="button" class="zui-btn zui-btn-primary" data-chat>${esc(T.chat)}</button>`,
  );
  return links.join("");
}
function successPanel(form, o, extra = "") {
  const kind = o.kind || "contact";
  const title =
    {
      newsletter: T.subscribed,
      booking: T.booked,
      login: T.authDemo,
      signup: T.authDemo,
    }[kind] || T.thanks;
  const custom = form.querySelector("[data-ui-success]");
  const panel = document.createElement("div");
  panel.className = "zui-success";
  panel.setAttribute("role", "status");
  panel.tabIndex = -1;
  panel.innerHTML =
    `<div class="zui-success-icon" aria-hidden="true">✓</div>` +
    (custom ? custom.innerHTML : `<h3>${esc(title)}</h3>`) +
    extra +
    `<p class="zui-demo-note">${esc(kind === "login" || kind === "signup" ? T.authDemo : T.demo)}</p>` +
    `<div class="zui-actions">${kind === "login" || kind === "signup" ? "" : contactLinks(o)}<button type="button" class="zui-btn zui-again">${esc(T.again)}</button></div>`;
  form.hidden = true;
  form.after(panel);
  panel.focus();
  panel.querySelector(".zui-again").addEventListener("click", () => {
    panel.remove();
    form.reset();
    form.hidden = false;
    const st =
      form.zuiStepper || form.querySelector("[data-ui~=stepper]")?.zuiStepper;
    if (st) st.show(0);
    form.dispatchEvent(new Event("input"));
  });
}
function bindForm(form, o, onValid) {
  // A form marked both data-ui="form" and inside checkout/booking: first binding wins.
  if (form.zuiForm) return;
  form.zuiForm = true;
  form.noValidate = true;
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const st =
      form.zuiStepper || form.querySelector("[data-ui~=stepper]")?.zuiStepper;
    if (!validate(form)) {
      if (st) {
        const bad = st.steps.findIndex((s) =>
          s.querySelector('[aria-invalid="true"]'),
        );
        if (bad >= 0 && bad !== st.index) {
          st.show(bad);
          validate(st.steps[bad]);
        }
      }
      return;
    }
    onValid ? onValid(form) : successPanel(form, o, summary(form, o));
  });
  form.addEventListener("input", (e) => {
    const f = e.target;
    if (f.getAttribute && f.getAttribute("aria-invalid") === "true")
      showError(f, fieldError(f));
  });
}
function summary(form, o) {
  if (o.kind === "booking") {
    const d = form.querySelector('input[type="date"]');
    const s = form.querySelector("[data-ui-slot-input]");
    if (d && d.value)
      return `<p><strong>${esc(d.value)}${s && s.value ? ` · ${esc(s.value)}` : ""}</strong></p>`;
  }
  if (o.kind === "quote") {
    const t = form.querySelector("[data-ui-total]");
    if (t)
      return `<p><strong>${esc(T.total)}: ${esc(t.textContent)}</strong></p>`;
  }
  return "";
}
UI.form = (el, o) => {
  const form = el.tagName === "FORM" ? el : el.querySelector("form");
  if (!form) return;
  if (el !== form) Object.assign(o, opts(form), o);
  if (
    (o.kind === "login" || o.kind === "signup") &&
    !form.querySelector(".zui-demo-note")
  ) {
    const n = document.createElement("p");
    n.className = "zui-demo-note";
    n.textContent = T.authDemo;
    form.prepend(n);
  }
  bindForm(form, o);
};

UI.booking = (el, o) => {
  const form =
    el.tagName === "FORM" ? el : el.closest("form") || el.querySelector("form");
  let date = el.querySelector('input[type="date"]');
  if (!date) {
    date = document.createElement("input");
    date.type = "date";
    date.name = "date";
    date.required = true;
    el.prepend(date);
  }
  const today = new Date();
  date.min = new Date(today.getTime() - today.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 10);
  const slots = String(
    o.slots || "10:00,11:00,12:00,13:00,15:00,16:00,17:00,18:00",
  )
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const closed = String(o.closed || "")
    .toLowerCase()
    .split(",")
    .map((s) => s.trim().slice(0, 3))
    .filter(Boolean);
  const box = document.createElement("div");
  box.className = "zui-slots";
  box.setAttribute("role", "radiogroup");
  const hidden = document.createElement("input");
  hidden.type = "hidden";
  hidden.name = o.name || "slot";
  hidden.required = true;
  hidden.dataset.uiSlotInput = "1";
  slots.forEach((s) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "zui-slot";
    b.setAttribute("role", "radio");
    b.setAttribute("aria-checked", "false");
    b.textContent = s;
    b.addEventListener("click", () => {
      $$(".zui-slot", box).forEach((x) =>
        x.setAttribute("aria-checked", String(x === b)),
      );
      hidden.value = s;
      showError(hidden, "");
    });
    box.append(b);
  });
  date.after(box);
  box.after(hidden);
  date.addEventListener("change", () => {
    const day = date.value
      ? new Date(date.value + "T12:00")
          .toLocaleDateString("en-US", { weekday: "short" })
          .toLowerCase()
      : "";
    const shut = closed.includes(day);
    $$(".zui-slot", box).forEach((b) => (b.disabled = shut));
    date.dataset.uiError = shut ? T.closed : "";
    showError(date, shut ? T.closed : "");
    if (shut) hidden.value = "";
  });
  if (form && !form.dataset.zuiBound && form.dataset.ui !== "form") {
    form.dataset.zuiBound = "1";
    bindForm(form, { ...opts(form), kind: "booking", ...o });
  }
};

UI.quote = (el, o) => {
  const out = el.querySelector("[data-ui-total]");
  const cur = o.currency || cfg.currency;
  const calc = () => {
    let t = num(o.base);
    $$("input, select", el).forEach((f) => {
      if (f.type === "checkbox" || f.type === "radio") {
        if (f.checked) t += num(f.dataset.price);
      } else if (f.tagName === "SELECT") {
        const opt = f.selectedOptions[0];
        t += num(opt && opt.dataset.price);
      } else if (f.dataset.rate) {
        t += num(f.value) * num(f.dataset.rate);
      }
    });
    if (out) out.textContent = money(Math.max(0, t), cur);
  };
  el.addEventListener("input", calc);
  el.addEventListener("change", calc);
  calc();
};

UI.pricing = (el) => {
  const sw = el.querySelector("[data-ui-billing]");
  const set = (yearly) => {
    el.classList.toggle("is-yearly", yearly);
    $$("[data-monthly]", el).forEach(
      (p) =>
        (p.textContent = yearly
          ? p.dataset.yearly || p.dataset.monthly
          : p.dataset.monthly),
    );
    $$("[data-ui-period]", el).forEach(
      (p) =>
        (p.textContent = yearly
          ? p.dataset.yearlyLabel || "/year"
          : p.dataset.monthlyLabel || "/month"),
    );
    if (sw)
      $$("[data-value]", sw).forEach((b) =>
        b.setAttribute(
          "aria-pressed",
          String((b.dataset.value === "yearly") === yearly),
        ),
      );
  };
  if (!sw) return set(false);
  if (sw.matches('input[type="checkbox"]')) {
    sw.addEventListener("change", () => set(sw.checked));
    set(sw.checked);
  } else {
    $$("[data-value]", sw).forEach((b) => {
      if (b.tagName === "BUTTON") b.type = "button";
      b.addEventListener("click", () => set(b.dataset.value === "yearly"));
    });
    set(false);
  }
};

/* ------------------------------------------------------------- commerce */

function filterable(el, itemSel) {
  const grid = el.querySelector("[data-ui-grid]") || el;
  const items = $$(itemSel, grid);
  const q = el.querySelector("[data-ui-search]");
  const sort = el.querySelector("[data-ui-sort]");
  const filters = $$("[data-ui-filter]", el);
  const count = el.querySelector("[data-ui-count]");
  let cat = "all";
  const empty = document.createElement("p");
  empty.className = "zui-empty";
  empty.textContent = T.noMatch;
  empty.hidden = true;
  grid.after(empty);
  const run = () => {
    const term = (q ? q.value : "").trim().toLowerCase();
    const shown = items.filter((it) => {
      const cats = (it.dataset.category || "")
        .toLowerCase()
        .split(",")
        .map((s) => s.trim());
      const text = `${it.dataset.name || ""} ${it.textContent}`.toLowerCase();
      return (
        (cat === "all" || cats.includes(cat)) && (!term || text.includes(term))
      );
    });
    items.forEach((it) => (it.hidden = !shown.includes(it)));
    const s = sort ? sort.value : "";
    if (s) {
      const price = (it) => num(it.dataset.price);
      const name = (it) =>
        (it.dataset.name || it.textContent).trim().toLowerCase();
      const cmp = {
        "price-asc": (a, b) => price(a) - price(b),
        "price-desc": (a, b) => price(b) - price(a),
        name: (a, b) => name(a).localeCompare(name(b)),
      }[s];
      if (cmp) [...items].sort(cmp).forEach((it) => grid.append(it));
    }
    empty.hidden = shown.length > 0;
    if (count) count.textContent = `${shown.length} ${T.results}`;
  };
  filters.forEach((f) => {
    if (f.tagName === "SELECT") {
      f.addEventListener(
        "change",
        () => ((cat = (f.value || "all").toLowerCase()), run()),
      );
      return;
    }
    if (f.tagName === "BUTTON") f.type = "button";
    f.addEventListener("click", () => {
      cat = (f.dataset.uiFilter || "all").toLowerCase();
      filters.forEach((b) => {
        b.classList.toggle("is-active", b === f);
        b.setAttribute("aria-pressed", String(b === f));
      });
      run();
    });
  });
  if (q) q.addEventListener("input", run);
  if (sort) sort.addEventListener("change", run);
  run();
}
UI.products = (el) => filterable(el, "[data-product]");
UI.blog = (el) => filterable(el, "[data-category]");

function cartLine(it) {
  return (
    `<li class="zui-cart-line" data-id="${esc(it.id)}"><span class="zui-cart-name">${esc(it.name)}</span>` +
    `<span class="zui-qty"><button type="button" data-cart-dec aria-label="-">−</button><span>${it.qty}</span><button type="button" data-cart-inc aria-label="+">+</button></span>` +
    `<span class="zui-cart-price">${esc(money(it.price * it.qty))}</span>` +
    `<button type="button" class="zui-link" data-cart-remove aria-label="${esc(T.remove)} ${esc(it.name)}">${esc(T.remove)}</button></li>`
  );
}
function renderCart() {
  const qty = state.cart.reduce((n, it) => n + it.qty, 0);
  const total = state.cart.reduce((n, it) => n + it.qty * it.price, 0);
  $$("[data-cart-count]").forEach((n) => {
    n.textContent = String(qty);
    n.classList.toggle("is-empty", !qty);
  });
  $$("[data-cart-total]").forEach((n) => (n.textContent = money(total)));
  $$("[data-ui~=cart], [data-ui-summary]").forEach((box) => {
    const list = state.cart.length
      ? `<ul class="zui-cart-list">${state.cart.map(cartLine).join("")}</ul><p class="zui-cart-total"><span>${esc(T.total)}</span><strong>${esc(money(total))}</strong></p>`
      : `<p class="zui-empty">${esc(T.empty)}</p>`;
    const go =
      box.dataset.uiCheckout &&
      state.cart.length &&
      !box.matches("[data-ui-summary]")
        ? `<a class="zui-btn zui-btn-primary zui-block" href="${esc(box.dataset.uiCheckout)}">${esc(T.checkout)}</a>`
        : "";
    let slot = box.querySelector(":scope > .zui-cart-body");
    if (!slot) {
      slot = document.createElement("div");
      slot.className = "zui-cart-body";
      box.append(slot);
    }
    slot.innerHTML = list + go;
  });
}
function addToCart(btn) {
  const scope = btn.closest("[data-ui~=product], [data-product]") || document;
  const qtyIn = scope.querySelector && scope.querySelector("[data-ui-qty]");
  const name =
    btn.dataset.name || (scope.dataset && scope.dataset.name) || "Item";
  const variant = btn.dataset.variant ? ` (${btn.dataset.variant})` : "";
  const id =
    (btn.dataset.id || (scope.dataset && scope.dataset.id) || name)
      .toLowerCase()
      .replace(/\W+/g, "-") +
    (btn.dataset.variant
      ? `-${btn.dataset.variant.toLowerCase().replace(/\W+/g, "-")}`
      : "");
  const price = num(
    btn.dataset.price || (scope.dataset && scope.dataset.price),
  );
  const qty = Math.max(1, Math.round(num(qtyIn ? qtyIn.value : 1)) || 1);
  const cart = state.cart.slice();
  const hit = cart.find((it) => it.id === id);
  if (hit) hit.qty += qty;
  else cart.push({ id, name: name + variant, price, qty });
  save("cart", cart);
  renderCart();
  toast(`${T.added}: ${name}`);
  btn.classList.add("is-added");
  setTimeout(() => btn.classList.remove("is-added"), 900);
}
function changeCart(id, delta) {
  let cart = state.cart.map((it) => ({ ...it }));
  const it = cart.find((x) => x.id === id);
  if (!it) return;
  it.qty += delta;
  if (delta === -Infinity || it.qty <= 0)
    cart = cart.filter((x) => x.id !== id);
  save("cart", cart);
  renderCart();
}
UI.cart = () => renderCart();

function renderWish() {
  $$("[data-add-to-wishlist]").forEach((b) => {
    const on = state.wishlist.includes(
      b.dataset.addToWishlist || b.dataset.id || "",
    );
    b.classList.toggle("is-active", on);
    b.setAttribute("aria-pressed", String(on));
  });
  $$("[data-wishlist-count]").forEach(
    (n) => (n.textContent = String(state.wishlist.length)),
  );
}
UI.wishlist = () => renderWish();

UI.product = (el) => {
  $$("[data-ui-qty]", el).forEach((q) => {
    if (q.parentElement.classList.contains("zui-qty")) return;
    const wrap = document.createElement("span");
    wrap.className = "zui-qty";
    q.replaceWith(wrap);
    const dec = document.createElement("button");
    const inc = document.createElement("button");
    dec.type = inc.type = "button";
    dec.textContent = "−";
    inc.textContent = "+";
    dec.setAttribute("aria-label", "-");
    inc.setAttribute("aria-label", "+");
    if (!q.value) q.value = "1";
    q.min = q.min || "1";
    wrap.append(dec, q, inc);
    dec.addEventListener(
      "click",
      () => (q.value = String(Math.max(1, num(q.value) - 1))),
    );
    inc.addEventListener("click", () => (q.value = String(num(q.value) + 1)));
  });
  const variants = $$("[data-ui-variant]", el);
  const add = el.querySelector("[data-add-to-cart]");
  const priceOut = el.querySelector("[data-ui-price]");
  variants.forEach((v) => {
    if (v.tagName === "BUTTON") v.type = "button";
    v.addEventListener("click", () => {
      variants.forEach((x) => x.setAttribute("aria-pressed", String(x === v)));
      if (add) {
        add.dataset.variant = v.dataset.uiVariant || v.textContent.trim();
        if (v.dataset.price) add.dataset.price = v.dataset.price;
      }
      if (priceOut && v.dataset.price)
        priceOut.textContent = money(num(v.dataset.price));
    });
  });
  if (variants[0]) variants[0].click();
};

UI.checkout = (el, o) => {
  const form = el.tagName === "FORM" ? el : el.querySelector("form");
  if (!el.querySelector("[data-ui-summary]")) {
    const s = document.createElement("div");
    s.setAttribute("data-ui-summary", "");
    s.className = "zui-summary";
    (form || el).before(s);
  }
  renderCart();
  if (!form) return;
  bindForm(form, o, () => {
    const no = `ZY-${Date.now().toString(36).toUpperCase().slice(-6)}`;
    const total = money(state.cart.reduce((n, it) => n + it.qty * it.price, 0));
    save("cart", []);
    renderCart();
    successPanel(
      form,
      { ...o, kind: "order" },
      `<p><strong>${esc(T.order)}</strong></p><p>${esc(T.orderNo)}: <code>${no}</code> · ${esc(T.total)}: ${esc(total)}</p>`,
    );
  });
};

/* -------------------------------------------------------------- utility */

UI.search = (el) => {
  let input = el.querySelector("input");
  if (!input) {
    input = document.createElement("input");
    el.append(input);
  }
  input.type = "search";
  input.setAttribute(
    "aria-label",
    input.getAttribute("aria-label") || T.search,
  );
  if (!input.placeholder) input.placeholder = T.search;
  let out = el.querySelector("[data-ui-results]");
  if (!out) {
    out = document.createElement("ul");
    out.setAttribute("data-ui-results", "");
    el.append(out);
  }
  out.classList.add("zui-results");
  out.setAttribute("role", "listbox");
  const run = () => {
    const term = input.value.trim().toLowerCase();
    if (term.length < 2) return (out.innerHTML = "");
    const hits = cfg.search
      .map((p) => {
        const title = String(p.title || "").toLowerCase();
        const text = String(p.text || "").toLowerCase();
        const score =
          (title.includes(term) ? 3 : 0) + (text.includes(term) ? 1 : 0);
        return { p, score, at: text.indexOf(term) };
      })
      .filter((h) => h.score)
      .sort((a, b) => b.score - a.score)
      .slice(0, 8);
    out.innerHTML = hits.length
      ? hits
          .map(({ p, at }) => {
            const snip =
              at >= 0
                ? String(p.text).slice(Math.max(0, at - 40), at + 90)
                : String(p.text).slice(0, 120);
            return `<li role="option"><a href="${esc(p.path)}"><strong>${esc(p.title)}</strong><span>${esc(snip)}…</span></a></li>`;
          })
          .join("")
      : `<li class="zui-empty">${esc(T.noMatch)}</li>`;
  };
  input.addEventListener("input", run);
  input.addEventListener(
    "keydown",
    (e) => e.key === "Escape" && ((input.value = ""), run()),
  );
};

UI["theme-toggle"] = (el) => {
  const rootEl = document.documentElement;
  const apply = (t) => {
    rootEl.dataset.theme = t;
    el.setAttribute("aria-pressed", String(t === "dark"));
  };
  if (!el.getAttribute("aria-label"))
    el.setAttribute("aria-label", "Toggle dark mode");
  if (!el.textContent.trim()) el.textContent = "◐";
  apply(
    state.theme ||
      rootEl.dataset.theme ||
      (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"),
  );
  el.addEventListener("click", () => {
    const next = rootEl.dataset.theme === "dark" ? "light" : "dark";
    apply(next);
    save("theme", next);
  });
};

UI.lang = (el) => {
  const btns = $$("[data-lang]", el);
  const apply = (l) => {
    $$("[data-i18n]").forEach((n) => (n.hidden = n.dataset.i18n !== l));
    btns.forEach((b) =>
      b.setAttribute("aria-pressed", String(b.dataset.lang === l)),
    );
    document.documentElement.lang = l;
  };
  btns.forEach((b) => {
    if (b.tagName === "BUTTON") b.type = "button";
    b.addEventListener(
      "click",
      () => (apply(b.dataset.lang), save("lang", b.dataset.lang)),
    );
  });
  apply(state.lang || (btns[0] && btns[0].dataset.lang) || cfg.lang);
};

UI.cookie = (el) => {
  el.classList.add("zui-cookie");
  if (state.cookie) return el.remove();
  if (!el.querySelector("button")) {
    el.insertAdjacentHTML(
      "beforeend",
      `<div class="zui-actions"><button type="button" class="zui-btn" data-ui-decline>${esc(T.decline)}</button><button type="button" class="zui-btn zui-btn-primary" data-ui-accept>${esc(T.accept)}</button></div>`,
    );
  }
  el.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    save("cookie", b.hasAttribute("data-ui-decline") ? "declined" : "accepted");
    el.remove();
  });
};

UI.countdown = (el, o) => {
  const to = new Date(o.to || el.getAttribute("datetime") || "").getTime();
  if (!isFinite(to)) return;
  el.classList.add("zui-countdown");
  el.setAttribute("role", "timer");
  const tick = () => {
    const d = Math.max(0, to - Date.now());
    if (!d) {
      el.textContent = o.done || T.started;
      return clearInterval(id);
    }
    const parts = [
      [Math.floor(d / 864e5), T.days],
      [Math.floor(d / 36e5) % 24, T.hours],
      [Math.floor(d / 6e4) % 60, T.minutes],
      [Math.floor(d / 1e3) % 60, T.seconds],
    ];
    el.innerHTML = parts
      .map(
        ([n, l]) =>
          `<span class="zui-cd"><b>${String(n).padStart(2, "0")}</b><small>${esc(l)}</small></span>`,
      )
      .join("");
  };
  const id = setInterval(tick, 1000);
  tick();
};

UI.map = (el, o) => {
  const addr = String(o.address || el.textContent || "").trim();
  el.classList.add("zui-map");
  el.innerHTML =
    `<svg viewBox="0 0 400 220" role="img" aria-label="${esc(addr)}" preserveAspectRatio="xMidYMid slice">` +
    `<rect width="400" height="220" fill="var(--c-surface,#eef2f7)"/>` +
    `<g stroke="var(--c-border,#cbd5e1)" stroke-width="10" fill="none" stroke-linecap="round"><path d="M-10 60 L410 90"/><path d="M-10 170 L410 140"/><path d="M90 -10 L130 230"/><path d="M290 -10 L250 230"/></g>` +
    `<path d="M-10 200 C80 170 140 230 220 196 S340 160 410 186" stroke="color-mix(in srgb,var(--c-primary,#3b82f6) 35%,transparent)" stroke-width="16" fill="none"/>` +
    `<g transform="translate(200 104)"><circle r="20" fill="color-mix(in srgb,var(--c-primary,#3b82f6) 25%,transparent)"><animate attributeName="r" values="12;26;12" dur="2.4s" repeatCount="indefinite"/></circle>` +
    `<path d="M0 8 C-14 -6 -12 -26 0 -26 C12 -26 14 -6 0 8Z" fill="var(--c-primary,#3b82f6)"/><circle cy="-15" r="4.5" fill="#fff"/></g></svg>` +
    `<a class="zui-map-link" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(addr)}">📍 ${esc(addr)} · ${esc(T.maps)}</a>`;
};

/* ------------------------------------------------- delegated behaviours */

document.addEventListener("click", (e) => {
  const t = e.target;
  if (!t || !t.closest) return;
  const opener = t.closest("[data-ui-open]");
  if (opener) {
    e.preventDefault();
    openDialog(
      document.getElementById(opener.dataset.uiOpen.replace(/^#/, "")),
    );
    return;
  }
  const toggler = t.closest("[data-ui-toggle]");
  if (toggler) {
    const target = document.querySelector(toggler.dataset.uiToggle);
    if (target) {
      const on = !target.classList.contains("is-open");
      target.classList.toggle("is-open", on);
      toggler.setAttribute("aria-expanded", String(on));
    }
    return;
  }
  const add = t.closest("[data-add-to-cart]");
  if (add) {
    e.preventDefault();
    addToCart(add);
    return;
  }
  const wish = t.closest("[data-add-to-wishlist]");
  if (wish) {
    e.preventDefault();
    const id =
      wish.dataset.addToWishlist ||
      wish.dataset.id ||
      wish.closest("[data-product]")?.dataset.name ||
      "";
    if (!wish.dataset.addToWishlist) wish.dataset.addToWishlist = id;
    const list = state.wishlist.includes(id)
      ? state.wishlist.filter((x) => x !== id)
      : [...state.wishlist, id];
    save("wishlist", list);
    renderWish();
    if (list.includes(id)) toast(T.wish);
    return;
  }
  const line = t.closest(".zui-cart-line");
  if (line) {
    const id = line.dataset.id;
    if (t.closest("[data-cart-inc]")) changeCart(id, 1);
    else if (t.closest("[data-cart-dec]")) changeCart(id, -1);
    else if (t.closest("[data-cart-remove]"))
      (changeCart(id, -Infinity), toast(T.removed));
  }
});
addEventListener("keydown", (e) => {
  if (e.key !== "Escape") return;
  $$(".zui-modal.is-open, .zui-drawer.is-open").forEach(closeDialog);
});

/* ----------------------------------------------------------------- init */

function mount(scope = document) {
  const els = $$("[data-ui]", scope);
  // Dialogs first so openers work; forms last so steppers exist before them.
  const rank = (el) =>
    /\b(modal|drawer)\b/.test(el.dataset.ui)
      ? 0
      : /\bform\b/.test(el.dataset.ui)
        ? 2
        : 1;
  els
    .sort((a, b) => rank(a) - rank(b))
    .forEach((el) => {
      if (el.dataset.zuiState) return;
      for (const name of el.dataset.ui.trim().split(/\s+/)) {
        const fn = UI[name];
        if (!fn) continue;
        try {
          fn(el, opts(el));
        } catch (err) {
          el.dataset.zuiState = "error";
          report(err, name);
        }
      }
      if (!el.dataset.zuiState) el.dataset.zuiState = "on";
    });
  renderCart();
  renderWish();
}

window.ZUI = {
  version: VERSION,
  mount,
  names: () => Object.keys(UI),
  state,
  toast,
};
document.documentElement.classList.add("zui-ready");
if (document.readyState === "loading")
  document.addEventListener("DOMContentLoaded", () => mount());
else mount();
