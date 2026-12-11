// Catalogue of the Studio kits (public/studio-kit). The AI sees these docs and
// the validator only accepts these names. Keep in sync with studio-kit/*.js;
// scripts/check-kit.mjs fails if a name exists on one side only.

export const SCENES = [
  "particles",
  "blob",
  "globe",
  "shapes",
  "waves",
  "galaxy",
  "torus",
  "network",
  "orb",
] as const;

export const FX_NAMES = [
  "scene",
  "camera-story",
  "reveal",
  "stagger",
  "split",
  "parallax",
  "hscroll",
  "counter",
  "marquee",
  "magnetic",
  "tilt",
  "cursor",
  "spotlight",
  "svg-draw",
  "glow",
  "typewriter",
  "mask",
  "progress",
] as const;

export const UI_NAMES = [
  "header",
  "nav",
  "mega",
  "breadcrumb",
  "back-to-top",
  "modal",
  "drawer",
  "lightbox",
  "tabs",
  "accordion",
  "carousel",
  "rotator",
  "timeline",
  "compare",
  "stepper",
  "form",
  "booking",
  "quote",
  "pricing",
  "products",
  "blog",
  "cart",
  "wishlist",
  "product",
  "checkout",
  "search",
  "theme-toggle",
  "lang",
  "cookie",
  "countdown",
  "map",
] as const;

// Common wrong names the model uses -> the real one.
export const ALIASES: Record<string, string> = {
  fade: "reveal",
  "fade-in": "reveal",
  "fade-up": "reveal",
  "scroll-reveal": "reveal",
  animate: "reveal",
  "split-text": "split",
  "text-split": "split",
  count: "counter",
  "count-up": "counter",
  number: "counter",
  ticker: "marquee",
  "3d": "scene",
  hero3d: "scene",
  three: "scene",
  webgl: "scene",
  canvas: "scene",
  "tilt-card": "tilt",
  magnet: "magnetic",
  draw: "svg-draw",
  "line-draw": "svg-draw",
  "horizontal-scroll": "hscroll",
  "scroll-progress": "progress",
  "glow-border": "glow",
  typing: "typewriter",
  menu: "nav",
  navbar: "nav",
  "mobile-menu": "nav",
  faq: "accordion",
  slider: "carousel",
  testimonials: "rotator",
  testimonial: "rotator",
  gallery: "lightbox",
  "pricing-toggle": "pricing",
  shop: "products",
  catalog: "products",
  "product-grid": "products",
  filter: "blog",
  "blog-filter": "blog",
  "contact-form": "form",
  contact: "form",
  newsletter: "form",
  "multi-step": "stepper",
  steps: "stepper",
  calculator: "quote",
  "quote-calculator": "quote",
  appointment: "booking",
  reservation: "booking",
  "dark-mode": "theme-toggle",
  theme: "theme-toggle",
  language: "lang",
  "cookie-banner": "cookie",
  timer: "countdown",
  "back-top": "back-to-top",
  dialog: "modal",
  sidebar: "drawer",
  comparison: "compare",
};

// Short docs shown to the page-coding model. One working example each.
export const KIT_DOCS = `STUDIO KIT — tested components already loaded on every page. Use them instead of writing your own JS.
Effects: add data-fx="name" (several names may be space-separated) and options as data-fx-* attributes.
- scene: a WebGL 3D background behind the element's own content. data-fx-scene = ${SCENES.join(" | ")}; optional data-fx-speed, data-fx-density (0.5-1.5), data-fx-colors="#hex,#hex,#hex", data-fx-parallax="false". Give the element a height (e.g. min-height:100vh hero). Example: <section class="hero" data-fx="scene" data-fx-scene="blob" style="min-height:92vh">...hero content...</section>
- camera-story: a tall section with a 3D scene whose camera flies as you scroll; put 3-4 story blocks inside. <section data-fx="camera-story" data-fx-scene="shapes"><div class="story">...</div>...</section>
- reveal: animate in on scroll. data-fx-type = fade | slide | left | right | scale | blur | clip; data-fx-delay="0.2". <h2 data-fx="reveal" data-fx-type="blur">...</h2>
- stagger: children animate in one after another. <div class="grid" data-fx="stagger">cards…</div>
- split: headline animates word by word (data-fx-by="chars" for letters). <h1 data-fx="split">...</h1>
- parallax: element drifts on scroll. data-fx-speed="0.2"
- hscroll: section pinned while its track scrolls sideways; first child is the track (display:flex row of cards).
- counter: number counts up from 0 to the number already written inside. <span data-fx="counter">1,50,000</span>+
- marquee: endless horizontal ticker of its children. data-fx-speed (seconds per loop), data-fx-reverse="true".
- magnetic: button follows the cursor slightly. tilt: 3D tilt card with glare. spotlight: glow follows the cursor inside the element. glow: animated gradient border.
- cursor: put data-fx="cursor" on <body> or any element once for a custom cursor ring. progress: reading progress bar (once per page).
- svg-draw: strokes of an inline SVG draw themselves on scroll. typewriter: cycles words. <span data-fx="typewriter" data-fx-words="websites|apps|brands">websites</span>
- mask: block revealed by a colour sweep.
Interactions: add data-ui="name" and options as data-ui-* attributes. All state is in memory; forms never send anything.
- header: <header data-ui="header" data-ui-variant="sticky|transparent"> (gets .is-scrolled after scrolling).
- nav: mobile menu. <nav data-ui="nav"><button data-ui-menu-button aria-label="Menu">☰</button><div data-ui-menu>links…</div></nav> (the kit handles the mobile drawer, keep desktop styling yours).
- mega: <div data-ui="mega"><button>Services</button><div data-ui-mega-panel>links…</div></div>
- breadcrumb: <nav data-ui="breadcrumb"></nav> (auto-filled). back-to-top: <button data-ui="back-to-top"></button>
- modal / drawer: <div data-ui="modal" id="quote-modal">content</div> opened by any <button data-ui-open="quote-modal">; data-ui-side="left" for drawers. Close button is added.
- lightbox: <div data-ui="lightbox"><div data-ui-item data-caption="...">CSS/SVG artwork</div>…</div>
- tabs: <div data-ui="tabs"><div><button data-ui-tab>A</button><button data-ui-tab>B</button></div><div data-ui-tab-panel>…</div><div data-ui-tab-panel>…</div></div>
- accordion: <div data-ui="accordion"><details><summary>Question</summary><div>Answer</div></details>…</div>
- carousel: <div data-ui="carousel" data-ui-per-view="3" data-ui-autoplay="5000">slides…</div>. rotator: <div data-ui="rotator">quotes…</div> (one at a time).
- timeline: <ol data-ui="timeline"><li>…</li></ol>. compare: <div data-ui="compare" data-ui-highlight="2"><table>…</table></div>
- form: <form data-ui="form" data-ui-kind="contact|newsletter|booking|quote|login|signup" data-ui-email="..." data-ui-phone="..." data-ui-whatsapp="...">fields with name, required, type=email/tel, minlength…<button type="submit">Send</button></form> — validates, then shows an honest demo success message with email/call/WhatsApp/chat buttons. Put real contact details from the sources in data-ui-email/phone/whatsapp.
- stepper (multi-step form): inside the form <div data-ui="stepper"><div data-ui-step data-title="You">fields <button type="button" data-ui-next>Next</button></div><div data-ui-step data-title="Details">fields <button type="button" data-ui-prev>Back</button></div></div> then the submit button.
- booking: inside a booking form <div data-ui="booking" data-ui-slots="12:00,13:00,19:30" data-ui-closed="mon"><label>Date <input type="date" name="date" required></label></div>
- quote: <div data-ui="quote" data-ui-base="0" data-ui-currency="₹"> inputs with data-price (checkbox/radio/option) or data-rate (number) … <strong data-ui-total></strong></div>
- pricing: <div data-ui="pricing"><div data-ui-billing><button data-value="monthly">Monthly</button><button data-value="yearly">Yearly</button></div> … <span data-monthly="1,499" data-yearly="14,999">1,499</span><span data-ui-period>/month</span></div>
- products: <div data-ui="products"><input data-ui-search placeholder="Search"><select data-ui-sort><option value="">Sort</option><option value="price-asc">Price ↑</option><option value="price-desc">Price ↓</option><option value="name">Name</option></select><button data-ui-filter="all">All</button><button data-ui-filter="cakes">Cakes</button><div data-ui-grid><article data-product data-name="…" data-price="650" data-category="cakes">… <button data-add-to-cart data-name="…" data-price="650">Add to cart</button> <button data-add-to-wishlist aria-label="Save">♡</button></article></div><p data-ui-count></p></div>
- cart: anywhere: <span data-cart-count>0</span>, <span data-cart-total></span>; full cart list: <div data-ui="cart" data-ui-checkout="checkout.html"></div> (often inside a drawer). Cart and wishlist persist across pages.
- product (detail page): <div data-ui="product" data-name="…" data-price="220"><button data-ui-variant data-price="220">Small</button><button data-ui-variant data-price="400">Large</button><span data-ui-price></span><input data-ui-qty value="1"><button data-add-to-cart>Add to cart</button></div>
- checkout: <div data-ui="checkout"><form>address/contact fields + submit</form></div> (order summary is added; ends in a clearly labelled demo thank-you).
- wishlist: <span data-ui="wishlist" data-wishlist-count>0</span>
- blog: <div data-ui="blog"><button data-ui-filter="all">All</button><button data-ui-filter="news">News</button><article data-category="news">…</article></div>
- search: <div data-ui="search"><input placeholder="Search the site"></div> (searches every page of the site).
- theme-toggle: <button data-ui="theme-toggle" aria-label="Dark mode"></button>. lang: <div data-ui="lang"><button data-lang="en">EN</button><button data-lang="gu">ગુ</button></div> + blocks with data-i18n="en" / data-i18n="gu".
- cookie: <div data-ui="cookie">One honest sentence about cookies.</div>. countdown: <div data-ui="countdown" data-ui-to="2027-01-31T18:00"></div>. map: <div data-ui="map" data-ui-address="full address"></div>
- Chat: any element with data-chat (optional data-q="question") opens the site's AI assistant.`;
