// Studio build: shared types, the font allowlist, industry page checklists
// and hand-tuned design presets. Pure module (no Convex imports).

export type MotionLevel = "none" | "subtle" | "rich" | "cinematic";

export interface SpecSection {
  type: string;
  goal: string;
}
export interface SpecPage {
  path: string;
  title: string;
  purpose: string;
  inNav: boolean;
  sections: SpecSection[];
  features: string[];
}
export interface SiteSpec {
  brand: {
    name: string;
    tagline: string;
    pitch: string;
    tone: string;
    lang: string;
  };
  industry: string;
  siteType: string;
  pages: SpecPage[];
  design: {
    style: string;
    palette: string;
    font: string;
    layout: string;
    corners: string;
    density: string;
    darkToggle: boolean;
  };
  motion: {
    level: MotionLevel;
    heroScene: string;
    scroll: string;
    transition: string;
  };
  navigation: {
    header: string;
    footerColumns: string[];
    ctaLabel: string;
    ctaTarget: string;
  };
  chatGreeting: string;
  contact: { email: string; phone: string; whatsapp: string; address: string };
  currency: string;
}

export interface DesignTokens {
  scheme: "light" | "dark";
  colors: {
    bg: string;
    surface: string;
    text: string;
    muted: string;
    primary: string;
    onPrimary: string;
    accent: string;
    border: string;
  };
  font: string;
  radius: number;
  shadow: "none" | "soft" | "hard" | "glow";
  spacing: "compact" | "comfortable" | "airy";
  typeScale: number;
  gradient: [string, string, string];
  pattern: "none" | "dots" | "grid" | "noise" | "lines" | "mesh";
}

// Google Fonts allowlist. q = css2 family query; stacks always end in a system font.
export const FONTS: Record<
  string,
  { head: string; body: string; q: string[] }
> = {
  inter: {
    head: "Inter",
    body: "Inter",
    q: ["Inter:wght@400;500;600;700;800"],
  },
  jakarta: {
    head: "Plus Jakarta Sans",
    body: "Inter",
    q: ["Plus+Jakarta+Sans:wght@500;700;800", "Inter:wght@400;500;600"],
  },
  space: {
    head: "Space Grotesk",
    body: "Inter",
    q: ["Space+Grotesk:wght@500;700", "Inter:wght@400;500;600"],
  },
  syne: {
    head: "Syne",
    body: "Inter",
    q: ["Syne:wght@600;700;800", "Inter:wght@400;500;600"],
  },
  sora: {
    head: "Sora",
    body: "Inter",
    q: ["Sora:wght@500;600;700;800", "Inter:wght@400;500;600"],
  },
  outfit: {
    head: "Outfit",
    body: "Outfit",
    q: ["Outfit:wght@400;500;600;700;800"],
  },
  poppins: {
    head: "Poppins",
    body: "Poppins",
    q: ["Poppins:wght@400;500;600;700;800"],
  },
  bricolage: {
    head: "Bricolage Grotesque",
    body: "Inter",
    q: ["Bricolage+Grotesque:wght@500;700;800", "Inter:wght@400;500;600"],
  },
  fraunces: {
    head: "Fraunces",
    body: "Inter",
    q: ["Fraunces:wght@500;700;900", "Inter:wght@400;500;600"],
  },
  playfair: {
    head: "Playfair Display",
    body: "Lato",
    q: ["Playfair+Display:wght@500;700;900", "Lato:wght@400;700"],
  },
  dmserif: {
    head: "DM Serif Display",
    body: "DM Sans",
    q: ["DM+Serif+Display", "DM+Sans:wght@400;500;700"],
  },
  mono: {
    head: "JetBrains Mono",
    body: "Inter",
    q: ["JetBrains+Mono:wght@500;700;800", "Inter:wght@400;500;600"],
  },
  gujarati: {
    head: "Hind Vadodara",
    body: "Hind Vadodara",
    q: ["Hind+Vadodara:wght@400;500;600;700"],
  },
  hindi: {
    head: "Mukta",
    body: "Hind",
    q: ["Mukta:wght@500;700;800", "Hind:wght@400;500;600"],
  },
};
export const FONT_IDS = Object.keys(FONTS);
// Script fallbacks so Gujarati/Hindi copy renders in any Latin pairing.
export const SCRIPT_FONT: Record<string, { family: string; q: string }> = {
  gu: {
    family: "Noto Sans Gujarati",
    q: "Noto+Sans+Gujarati:wght@400;600;700",
  },
  hi: {
    family: "Noto Sans Devanagari",
    q: "Noto+Sans+Devanagari:wght@400;600;700",
  },
};

export const SITE_TYPES = [
  "restaurant",
  "agency",
  "saas",
  "clinic",
  "realestate",
  "portfolio",
  "school",
  "ecommerce",
  "event",
  "ngo",
  "personal",
  "business",
] as const;

type Need = [path: string, title: string, purpose: string, sections: string[]];
const LEGAL: Need[] = [
  [
    "privacy.html",
    "Privacy Policy",
    "Explain plainly what data the site collects and how it is used.",
    ["content"],
  ],
  ["terms.html", "Terms", "Terms of using the site and services.", ["content"]],
];
// Minimum pages each kind of site needs; the AI's plan is merged on top.
const CHECKLIST: Record<string, Need[]> = {
  restaurant: [
    [
      "index.html",
      "Home",
      "Welcome guests, show signature dishes and drive reservations.",
      ["hero", "features", "testimonials", "cta"],
    ],
    [
      "menu.html",
      "Menu",
      "Full menu with categories, prices and dietary notes.",
      ["menu", "faq"],
    ],
    [
      "about.html",
      "About",
      "The story, the people and the values.",
      ["content", "timeline"],
    ],
    [
      "gallery.html",
      "Gallery",
      "Visual impression of food and ambience (CSS/SVG art).",
      ["gallery"],
    ],
    [
      "reservations.html",
      "Reservations",
      "Book a table: date, time slot, guests.",
      ["booking", "faq"],
    ],
    [
      "contact.html",
      "Contact",
      "Address, map, hours and contact form.",
      ["contact", "map"],
    ],
  ],
  saas: [
    [
      "index.html",
      "Home",
      "Explain the product value and convert visitors to sign-ups.",
      ["hero", "logos", "features", "stats", "testimonials", "cta"],
    ],
    [
      "features.html",
      "Features",
      "Every feature in depth.",
      ["features", "tabs", "cta"],
    ],
    [
      "pricing.html",
      "Pricing",
      "Plans with a monthly/yearly toggle and a comparison table.",
      ["pricing", "compare", "faq"],
    ],
    [
      "integrations.html",
      "Integrations",
      "Tools the product connects with.",
      ["grid", "cta"],
    ],
    ["about.html", "About", "Mission, team and story.", ["content", "team"]],
    ["blog.html", "Blog", "Article list with category filter.", ["blog"]],
    ["blog-post-1.html", "Blog post", "A full article.", ["article"]],
    ["blog-post-2.html", "Blog post", "A second full article.", ["article"]],
    ["contact.html", "Contact", "Sales and support contact form.", ["contact"]],
    ["login.html", "Log in", "Demo login form.", ["form"]],
    ["signup.html", "Sign up", "Demo sign-up form.", ["form"]],
  ],
  agency: [
    [
      "index.html",
      "Home",
      "Showcase the studio and win enquiries.",
      ["hero", "work", "services", "stats", "cta"],
    ],
    [
      "services.html",
      "Services",
      "Each service with scope and starting price.",
      ["services", "process", "faq"],
    ],
    ["work.html", "Work", "Case studies / portfolio.", ["portfolio"]],
    ["about.html", "About", "Team, values and story.", ["content", "team"]],
    [
      "process.html",
      "Process",
      "How a project runs, step by step.",
      ["steps", "faq"],
    ],
    [
      "contact.html",
      "Contact",
      "Project enquiry form and details.",
      ["contact"],
    ],
  ],
  clinic: [
    [
      "index.html",
      "Home",
      "Build trust and drive appointments.",
      ["hero", "services", "doctors", "testimonials", "cta"],
    ],
    [
      "services.html",
      "Services",
      "Treatments and services offered.",
      ["services", "faq"],
    ],
    ["doctors.html", "Doctors", "Doctors and specialists.", ["team"]],
    [
      "appointments.html",
      "Appointments",
      "Book an appointment with date and slot.",
      ["booking"],
    ],
    ["about.html", "About", "The clinic, values and facilities.", ["content"]],
    [
      "contact.html",
      "Contact",
      "Address, hours, map, contact form.",
      ["contact", "map"],
    ],
  ],
  realestate: [
    [
      "index.html",
      "Home",
      "Featured properties and lead capture.",
      ["hero", "listings", "stats", "cta"],
    ],
    [
      "listings.html",
      "Listings",
      "All properties with filter and search.",
      ["products"],
    ],
    [
      "property.html",
      "Property details",
      "One property in depth with enquiry form.",
      ["detail", "form"],
    ],
    ["about.html", "About", "The agency and team.", ["content", "team"]],
    ["contact.html", "Contact", "Contact form and map.", ["contact", "map"]],
  ],
  portfolio: [
    [
      "index.html",
      "Home",
      "Introduce the person/studio with signature work.",
      ["hero", "work", "cta"],
    ],
    ["work.html", "Work", "Projects and case studies.", ["portfolio"]],
    ["about.html", "About", "Bio, skills, timeline.", ["content", "timeline"]],
    ["contact.html", "Contact", "Contact form and links.", ["contact"]],
  ],
  school: [
    [
      "index.html",
      "Home",
      "Introduce the school and drive admissions.",
      ["hero", "programs", "stats", "testimonials", "cta"],
    ],
    ["courses.html", "Courses", "Courses and programs.", ["programs", "tabs"]],
    [
      "admissions.html",
      "Admissions",
      "Admission process with a multi-step application form.",
      ["steps", "stepper-form", "faq"],
    ],
    ["faculty.html", "Faculty", "Teachers and staff.", ["team"]],
    [
      "about.html",
      "About",
      "Vision, history, facilities.",
      ["content", "timeline"],
    ],
    ["contact.html", "Contact", "Contact form and map.", ["contact", "map"]],
  ],
  ecommerce: [
    [
      "index.html",
      "Home",
      "Featured products and collections.",
      ["hero", "products", "features", "testimonials"],
    ],
    [
      "shop.html",
      "Shop",
      "All products with filter, sort and search.",
      ["products"],
    ],
    [
      "product.html",
      "Product",
      "A product detail page with variants and add to cart.",
      ["product"],
    ],
    ["cart.html", "Cart", "Cart with quantities and total.", ["cart"]],
    [
      "checkout.html",
      "Checkout",
      "Checkout form ending in a demo thank-you.",
      ["checkout"],
    ],
    ["about.html", "About", "Brand story.", ["content"]],
    [
      "contact.html",
      "Contact",
      "Support contact form and FAQ.",
      ["contact", "faq"],
    ],
  ],
  event: [
    [
      "index.html",
      "Home",
      "Event pitch, date, countdown, tickets CTA.",
      ["hero", "countdown", "speakers", "cta"],
    ],
    [
      "schedule.html",
      "Schedule",
      "Agenda by day with tabs.",
      ["tabs", "timeline"],
    ],
    ["speakers.html", "Speakers", "Speakers and performers.", ["team"]],
    [
      "tickets.html",
      "Tickets",
      "Ticket tiers and a booking form.",
      ["pricing", "form"],
    ],
    ["venue.html", "Venue", "Venue, map, travel info.", ["content", "map"]],
    ["contact.html", "Contact", "Contact form.", ["contact"]],
  ],
  ngo: [
    [
      "index.html",
      "Home",
      "Mission, impact numbers, donate CTA.",
      ["hero", "stats", "programs", "cta"],
    ],
    ["about.html", "About", "Mission, history and team.", ["content", "team"]],
    ["programs.html", "Programs", "Programs and their impact.", ["programs"]],
    [
      "donate.html",
      "Donate",
      "Donation amounts calculator and demo form.",
      ["quote", "form"],
    ],
    ["volunteer.html", "Volunteer", "Volunteer sign-up form.", ["form"]],
    ["contact.html", "Contact", "Contact form and map.", ["contact", "map"]],
  ],
  personal: [
    ["index.html", "Home", "Introduce the person.", ["hero", "content", "cta"]],
    ["about.html", "About", "Story and timeline.", ["content", "timeline"]],
    ["contact.html", "Contact", "Contact form and links.", ["contact"]],
  ],
  business: [
    [
      "index.html",
      "Home",
      "Explain the offer and drive enquiries.",
      ["hero", "features", "testimonials", "cta"],
    ],
    [
      "services.html",
      "Services",
      "Products or services in detail.",
      ["services", "faq"],
    ],
    ["about.html", "About", "Story and team.", ["content"]],
    ["contact.html", "Contact", "Contact form and map.", ["contact", "map"]],
  ],
};
const NO_LEGAL = new Set(["portfolio", "personal"]);
const NOT_FOUND: Need = [
  "404.html",
  "Page not found",
  "Friendly 404 with links back to the main pages and the chat.",
  ["content"],
];

// Same page under another name ("reservations" vs "book-a-table").
const SYNONYMS: string[][] = [
  ["reservations", "reservation", "booking", "book", "book-a-table", "reserve"],
  ["work", "portfolio", "projects", "case-studies"],
  ["shop", "products", "store", "catalog", "collection"],
  ["product", "product-detail", "product-details", "item", "product-page"],
  ["cart", "basket", "bag"],
  ["contact", "contact-us"],
  ["about", "about-us", "story", "our-story"],
  ["appointments", "appointment", "book-appointment"],
  ["doctors", "team", "specialists"],
  ["courses", "programs", "classes"],
  ["listings", "properties"],
  ["blog", "news", "articles", "journal"],
  ["login", "sign-in", "signin"],
  ["signup", "sign-up", "register"],
  ["privacy", "privacy-policy"],
  ["terms", "terms-of-service", "terms-and-conditions"],
  ["donate", "donation", "give"],
];
const stem = (path: string): string =>
  path.replace(/\.html?$/i, "").toLowerCase();
export function samePage(a: string, b: string): boolean {
  const x = stem(a);
  const y = stem(b);
  if (x === y) return true;
  return SYNONYMS.some((g) => g.includes(x) && g.includes(y));
}

export function checklist(siteType: string): SpecPage[] {
  const type = CHECKLIST[siteType] ? siteType : "business";
  const needs = [
    ...CHECKLIST[type],
    ...(NO_LEGAL.has(type) ? [] : LEGAL),
    NOT_FOUND,
  ];
  return needs.map(([path, title, purpose, sections]) => ({
    path,
    title,
    purpose,
    inNav: ![
      "privacy.html",
      "terms.html",
      "404.html",
      "login.html",
      "signup.html",
      "blog-post-1.html",
      "blog-post-2.html",
      "property.html",
      "product.html",
      "cart.html",
      "checkout.html",
    ].includes(path),
    sections: sections.map((t) => ({ type: t, goal: "" })),
    features: [],
  }));
}

// Design presets, chosen by keyword when the design call fails.
interface Preset {
  keys: string[];
  tokens: DesignTokens;
}
const P = (
  keys: string[],
  scheme: "light" | "dark",
  [bg, surface, text, muted, primary, onPrimary, accent, border]: string[],
  font: string,
  radius: number,
  shadow: DesignTokens["shadow"],
  pattern: DesignTokens["pattern"],
  gradient: [string, string, string],
): Preset => ({
  keys,
  tokens: {
    scheme,
    colors: { bg, surface, text, muted, primary, onPrimary, accent, border },
    font,
    radius,
    shadow,
    spacing: "comfortable",
    typeScale: 1.25,
    gradient,
    pattern,
  },
});
export const PRESETS: Preset[] = [
  P(
    [
      "dark",
      "tech",
      "futur",
      "neon",
      "cyber",
      "ai",
      "3d",
      "space",
      "motion",
      "webgl",
    ],
    "dark",
    [
      "#07070c",
      "#12121c",
      "#f3f3f8",
      "#a3a3b8",
      "#8b5cf6",
      "#ffffff",
      "#22d3ee",
      "#26263a",
    ],
    "space",
    16,
    "glow",
    "grid",
    ["#8b5cf6", "#22d3ee", "#f472b6"],
  ),
  P(
    ["luxury", "premium", "elegant", "gold", "jewel", "fashion", "boutique"],
    "dark",
    [
      "#0d0c0a",
      "#17150f",
      "#f5efe3",
      "#b7ad98",
      "#c9a227",
      "#14110a",
      "#e8d9a8",
      "#2c281d",
    ],
    "playfair",
    4,
    "soft",
    "none",
    ["#c9a227", "#e8d9a8", "#7a5c12"],
  ),
  P(
    ["minimal", "clean", "simple", "swiss", "mono"],
    "light",
    [
      "#ffffff",
      "#f6f6f6",
      "#111111",
      "#5c5c5c",
      "#111111",
      "#ffffff",
      "#ff4d00",
      "#e4e4e4",
    ],
    "inter",
    6,
    "none",
    "none",
    ["#111111", "#ff4d00", "#9a9a9a"],
  ),
  P(
    ["playful", "fun", "kid", "colorful", "candy", "toy", "cute"],
    "light",
    [
      "#fff8ee",
      "#ffffff",
      "#2a1d3a",
      "#6b5a7d",
      "#ff4f8b",
      "#ffffff",
      "#ffc93c",
      "#f1e1cc",
    ],
    "outfit",
    24,
    "hard",
    "dots",
    ["#ff4f8b", "#ffc93c", "#5b8cff"],
  ),
  P(
    [
      "corporate",
      "professional",
      "finance",
      "consult",
      "law",
      "insurance",
      "bank",
    ],
    "light",
    [
      "#ffffff",
      "#f4f7fb",
      "#0f1b2d",
      "#53627a",
      "#1d4ed8",
      "#ffffff",
      "#0ea5e9",
      "#dde4ee",
    ],
    "jakarta",
    10,
    "soft",
    "none",
    ["#1d4ed8", "#0ea5e9", "#6366f1"],
  ),
  P(
    [
      "organic",
      "warm",
      "food",
      "restaurant",
      "bakery",
      "cafe",
      "earthy",
      "kitchen",
      "chai",
    ],
    "light",
    [
      "#fbf6ee",
      "#ffffff",
      "#2b1d14",
      "#6e5a4a",
      "#b4532a",
      "#ffffff",
      "#5f7a3a",
      "#eadfce",
    ],
    "fraunces",
    18,
    "soft",
    "noise",
    ["#b4532a", "#e3a857", "#5f7a3a"],
  ),
  P(
    [
      "clinic",
      "health",
      "medical",
      "wellness",
      "care",
      "dental",
      "hospital",
      "pharma",
    ],
    "light",
    [
      "#ffffff",
      "#f1f8f8",
      "#0d2b2f",
      "#4f6b6e",
      "#0f8b8d",
      "#ffffff",
      "#3bb273",
      "#d6e9e9",
    ],
    "jakarta",
    14,
    "soft",
    "none",
    ["#0f8b8d", "#3bb273", "#7dd3c0"],
  ),
  P(
    ["brutal", "bold", "raw", "edgy", "punk", "zine"],
    "light",
    [
      "#f4f1ea",
      "#ffffff",
      "#0a0a0a",
      "#3d3d3d",
      "#ff3b1f",
      "#ffffff",
      "#2b59ff",
      "#0a0a0a",
    ],
    "syne",
    0,
    "hard",
    "lines",
    ["#ff3b1f", "#2b59ff", "#ffd60a"],
  ),
  P(
    ["editorial", "magazine", "story", "journal", "writer", "author", "news"],
    "light",
    [
      "#f8f5ef",
      "#ffffff",
      "#1b1a17",
      "#625e55",
      "#9b2c2c",
      "#ffffff",
      "#2f4858",
      "#e3ddd1",
    ],
    "dmserif",
    2,
    "none",
    "none",
    ["#9b2c2c", "#2f4858", "#c8a96a"],
  ),
  P(
    [
      "glass",
      "gradient",
      "modern",
      "saas",
      "startup",
      "app",
      "product",
      "software",
    ],
    "dark",
    [
      "#0a0f1f",
      "#121a33",
      "#eef2ff",
      "#9aa6c7",
      "#6366f1",
      "#ffffff",
      "#06b6d4",
      "#24305a",
    ],
    "sora",
    18,
    "glow",
    "mesh",
    ["#6366f1", "#06b6d4", "#a855f7"],
  ),
  P(
    ["nature", "ngo", "eco", "green", "sustain", "farm", "garden", "charity"],
    "light",
    [
      "#f6faf3",
      "#ffffff",
      "#15291a",
      "#566b5a",
      "#2f7d46",
      "#ffffff",
      "#e0a526",
      "#dbe8d6",
    ],
    "bricolage",
    16,
    "soft",
    "dots",
    ["#2f7d46", "#9ccf6a", "#e0a526"],
  ),
  P(
    [
      "vibrant",
      "energetic",
      "event",
      "music",
      "sport",
      "gym",
      "fitness",
      "festival",
      "party",
    ],
    "dark",
    [
      "#120a17",
      "#1d1224",
      "#fbf3ff",
      "#bba7c6",
      "#ff6a3d",
      "#140a00",
      "#ffd23f",
      "#33213d",
    ],
    "syne",
    14,
    "glow",
    "noise",
    ["#ff6a3d", "#ffd23f", "#ff3d8b"],
  ),
];

export function presetFor(text: string): DesignTokens {
  const t = text.toLowerCase();
  let best = PRESETS[0];
  let score = -1;
  for (const p of PRESETS) {
    const s = p.keys.reduce((n, k) => n + (t.includes(k) ? 1 : 0), 0);
    if (s > score) {
      score = s;
      best = p;
    }
  }
  return JSON.parse(JSON.stringify(best.tokens)) as DesignTokens;
}

// Contact details pulled from the sources so forms can offer real channels.
export function extractContact(text: string): SiteSpec["contact"] {
  const email =
    text.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/)?.[0] ?? "";
  const phone = text.match(/(?:\+?\d[\d\s()-]{8,}\d)/)?.[0]?.trim() ?? "";
  const wa = /whats\s?app/i.test(text) ? phone : "";
  const address =
    text
      .match(/(?:address|studio|shop|location)\s*[:-]\s*([^\n]{10,140})/i)?.[1]
      ?.trim() ?? "";
  return { email, phone, whatsapp: wa, address };
}

/* ------------------------------------------------------- spec normaliser */

export const MAX_STUDIO_PAGES = 100;
const MOTION_LEVELS = ["none", "subtle", "rich", "cinematic"] as const;
const TRANSITIONS = ["none", "fade", "slide", "curtain"];
const SCENE_IDS = ["particles", "blob", "globe", "shapes", "waves", "galaxy", "torus", "network", "orb"];

const TYPE_KEYS: Record<string, RegExp> = {
  ecommerce: /\b(shop|store|e-?commerce|cart|checkout|catalog|buy online|products?)\b/gi,
  restaurant: /\b(restaurant|cafe|café|food|bakery|menu|dine|dining|thali|kitchen|chef|cuisine)\b/gi,
  saas: /\b(saas|software|platform|startup|api|dashboard|subscription|app)\b/gi,
  agency: /\b(agency|studio|creative|branding|marketing|design firm)\b/gi,
  clinic: /\b(clinic|doctor|dental|dentist|hospital|health|physio|therapy|medical)\b/gi,
  realestate: /\b(real estate|property|properties|realty|apartments?|villas?|flats?)\b/gi,
  portfolio: /\b(portfolio|photographer|illustrator|freelancer|artist|showreel)\b/gi,
  school: /\b(school|academy|course|courses|coaching|institute|tuition|college|classes)\b/gi,
  event: /\b(event|conference|festival|wedding|summit|concert|meetup|expo)\b/gi,
  ngo: /\b(ngo|charity|foundation|non-?profit|donat\w*|volunteer)\b/gi,
  personal: /\b(resume|cv|personal site|my blog|about me)\b/gi,
};
export function guessType(text: string): string {
  let best = "business";
  let score = 0;
  for (const [type, re] of Object.entries(TYPE_KEYS)) {
    const n = (text.match(re) ?? []).length;
    if (n > score) {
      score = n;
      best = type;
    }
  }
  return best;
}

const str = (v: unknown, max: number): string => (typeof v === "string" ? v.trim().slice(0, max) : "");
const rec = (v: unknown): Record<string, unknown> => (v && typeof v === "object" ? (v as Record<string, unknown>) : {});
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
// "Blog/Post 1.HTML" -> "post-1"
const fileStem = (v: string): string =>
  (v.split(/[?#]/)[0].split("/").pop() || "").replace(/\.html?$/i, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 50);

export function langOf(text: string, given: string): string {
  if (/[\u0A80-\u0AFF]/.test(text)) return "gu";
  if (/[\u0900-\u097F]/.test(text)) return "hi";
  const g = given.toLowerCase().slice(0, 2);
  return /^[a-z]{2}$/.test(g) ? g : "en";
}
function motionFrom(text: string): MotionLevel {
  if (/\b(3d|three\.?js|webgl|cinematic|immersive|motion|animated|animation)\b/i.test(text)) return "cinematic";
  if (/\b(minimal|simple|accessible|calm|no animation)\b/i.test(text)) return "subtle";
  return "rich";
}
function currencyFrom(text: string): string {
  if (/₹|\brs\.?\s?\d|\binr\b|rupee/i.test(text)) return "₹";
  if (/€|\beur\b/i.test(text)) return "€";
  if (/£|\bgbp\b/i.test(text)) return "£";
  if (/\$|\busd\b/i.test(text)) return "$";
  return "₹";
}
// The user named a page count or asked for one page: do not add checklist pages.
const explicitPages = (prompt: string): boolean =>
  /\b(one|single|1)[- ]page\b|\blanding page\b|\b\d{1,3}\s+pages?\b|\b(two|three|four|five|six|seven|eight|nine|ten)\s+pages?\b/i.test(prompt);

// raw = model output (may be partial or {}); facts are kept only if they
// appear in the user's own text.
export function normSpec(raw: unknown, site: { name: string; prompt: string }, sources: string): SiteSpec {
  const o = rec(raw);
  const facts = `${site.prompt}\n${sources}`;
  const b = rec(o.brand);
  const lang = langOf(site.prompt, str(b.lang, 10));
  const siteType = (SITE_TYPES as readonly string[]).includes(str(o.siteType, 20))
    ? str(o.siteType, 20)
    : guessType(facts);

  const seen = new Set<string>();
  const pages: SpecPage[] = [];
  const add = (p: Record<string, unknown>, fallbackTitle: string) => {
    if (pages.length >= MAX_STUDIO_PAGES) return;
    // Menu label, not an SEO title: drop "| Brand" / "— Brand" tails.
    const title =
      str(p.title, 80)
        .split(/\s+[|–—-]\s+/)[0]
        .trim() || fallbackTitle;
    let stem = pages.length ? fileStem(str(p.path, 120)) || fileStem(title) || "page" : "index";
    if (stem === "index" && pages.length) stem = "home";
    while (seen.has(stem)) stem = `${stem}-${pages.length + 1}`;
    seen.add(stem);
    pages.push({
      path: `${stem}.html`,
      title,
      purpose: str(p.purpose, 600),
      inNav: p.inNav !== false,
      sections: arr(p.sections).slice(0, 12).map((x) => {
        const sct = rec(x);
        return { type: str(sct.type, 40) || "content", goal: str(sct.goal, 300) };
      }),
      features: arr(p.features).map((f) => str(f, 80)).filter(Boolean).slice(0, 10),
    });
  };
  for (const p of arr(o.pages)) add(rec(p), `Page ${pages.length + 1}`);
  if (!pages.length) add({ title: "Home", purpose: "" }, "Home");
  if (!explicitPages(site.prompt)) {
    for (const need of checklist(siteType)) {
      if (pages.some((p) => samePage(p.path, need.path))) continue;
      // Articles the AI already planned under its own names.
      if (/^blog-post-/.test(need.path) &&
        pages.filter((p) => /article|post|guide|story|^blog-.+/.test(p.path)).length >= 2) continue;
      add({ ...need }, need.title);
    }
  }
  // Keep nav short: first 7 nav pages stay in the menu.
  let nav = 0;
  for (const p of pages) if (p.inNav && ++nav > 7) p.inNav = false;

  const d = rec(o.design);
  const m = rec(o.motion);
  const n = rec(o.navigation);
  const c = rec(o.contact);
  const found = extractContact(facts);
  const real = (v: string) => (v && facts.includes(v) ? v : "");
  const level = (MOTION_LEVELS as readonly string[]).includes(str(m.level, 12))
    ? (str(m.level, 12) as MotionLevel)
    : motionFrom(site.prompt);
  return {
    brand: {
      name: str(b.name, 80) || site.name,
      tagline: str(b.tagline, 160),
      pitch: str(b.pitch, 600),
      tone: str(b.tone, 120) || "confident, warm",
      lang,
    },
    industry: str(o.industry, 80) || siteType,
    siteType,
    pages,
    design: {
      style: str(d.style, 200) || site.prompt.slice(0, 160),
      palette: str(d.palette, 200),
      font: FONT_IDS.includes(str(d.font, 20)) ? str(d.font, 20) : lang === "gu" ? "gujarati" : lang === "hi" ? "hindi" : "jakarta",
      layout: str(d.layout, 200),
      corners: str(d.corners, 40),
      density: str(d.density, 40),
      darkToggle: d.darkToggle === true,
    },
    motion: {
      level,
      heroScene: SCENE_IDS.includes(str(m.heroScene, 20)) ? str(m.heroScene, 20) : "particles",
      scroll: str(m.scroll, 200),
      transition: TRANSITIONS.includes(str(m.transition, 12)) ? str(m.transition, 12) : "fade",
    },
    navigation: {
      header: str(n.header, 20) === "transparent" ? "transparent" : "sticky",
      footerColumns: arr(n.footerColumns).map((x) => str(x, 40)).filter(Boolean).slice(0, 4),
      ctaLabel: str(n.ctaLabel, 40),
      ctaTarget: pages.some((p) => p.path === fileStem(str(n.ctaTarget, 80)) + ".html")
        ? fileStem(str(n.ctaTarget, 80)) + ".html"
        : (pages.find((p) => /contact|book|reserv|appoint|signup|tickets/.test(p.path))?.path ?? "index.html"),
    },
    chatGreeting: str(o.chatGreeting, 200) || `Hi! Ask me anything about ${site.name}.`,
    contact: {
      email: real(str(c.email, 120)) || found.email,
      phone: real(str(c.phone, 40)) || found.phone,
      whatsapp: real(str(c.whatsapp, 40)) || found.whatsapp,
      address: real(str(c.address, 200)) || found.address,
    },
    currency: str(o.currency, 4) || currencyFrom(facts),
  };
}

export function checkStudioDefaults(): void {
  const ok = (cond: unknown, msg: string) => {
    if (!cond) throw new Error(`checkStudioDefaults: ${msg}`);
  };
  ok(guessType("A Gujarati thali restaurant with a menu") === "restaurant", "guess restaurant");
  ok(guessType("online store, cart and checkout for cakes") === "ecommerce", "guess ecommerce");
  ok(samePage("book-a-table.html", "reservations.html") && !samePage("menu.html", "about.html"), "samePage");
  const sources = "Call +91 98765 43210 or mail hello@thali.in. Address: 12 CG Road, Ahmedabad 380009";
  const s = normSpec(
    {
      brand: { name: "Thali House", lang: "en" },
      siteType: "restaurant",
      pages: [
        { path: "Home.html", title: "Home", inNav: true, sections: [{ type: "hero", goal: "x" }] },
        { path: "Book a Table", title: "Book", inNav: true },
        { path: "book-a-table.html", title: "Dup" },
      ],
      contact: { email: "fake@made.up", phone: "" },
      motion: { level: "bogus", heroScene: "nope" },
      design: { font: "comic" },
    },
    { name: "Thali", prompt: "ગુજરાતી થાળી restaurant website with 3D" },
    sources,
  );
  ok(s.pages[0].path === "index.html", "first page is index");
  ok(s.pages.some((p) => p.path === "book-a-table.html") && s.pages.some((p) => p.path === "book-a-table-3.html"), "dup paths made unique");
  ok(!s.pages.some((p) => p.path === "reservations.html"), "checklist page not duplicated by synonym");
  ok(["menu.html", "contact.html", "privacy.html", "404.html"].every((x) => s.pages.some((p) => p.path === x)), "checklist merged");
  ok(s.brand.lang === "gu" && s.design.font === "gujarati", "gujarati detected");
  ok(s.motion.level === "cinematic" && s.motion.heroScene === "particles", "motion defaults");
  ok(s.contact.email === "hello@thali.in" && s.contact.phone.includes("98765"), "invented email dropped, real one kept");
  ok(s.currency === "₹", "currency");
  const saas = normSpec(
    { siteType: "saas", pages: [{ title: "Home" }, { path: "blog.html", title: "Blog | LedgerLeaf" }, { path: "article-gst.html", title: "GST — LedgerLeaf" }, { path: "article-bank.html", title: "Bank" }] },
    { name: "L", prompt: "saas" }, "",
  );
  ok(!saas.pages.some((p) => p.path.startsWith("blog-post-")), "no duplicate blog posts");
  ok(saas.pages[1].title === "Blog" && saas.pages[2].title === "GST", "brand tail stripped from titles");
  const one = normSpec({ pages: [{ title: "Home" }] }, { name: "X", prompt: "a one-page landing page for my app" }, "");
  ok(one.pages.length === 1, "explicit one page respected");
  const empty = normSpec({}, { name: "Y", prompt: "clinic site" }, "");
  ok(empty.siteType === "clinic" && empty.pages.length >= 6, "default spec from checklist");
  ok(presetFor("luxury jewel boutique").font === "playfair", "preset by keyword");
  console.log("checkStudioDefaults: ok");
}
