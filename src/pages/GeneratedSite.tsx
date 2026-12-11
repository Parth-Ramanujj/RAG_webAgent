import React, { useEffect, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";
import { SiteChatWidget } from "../components/SiteChatWidget";

interface TemplateContent {
  name: string;
  tagline: string;
  themeColor: string;
  hero: { title: string; subtitle: string; cta: string };
  about: string;
  features: { title: string; desc: string }[];
  faq: { q: string; a: string }[];
  contact: string;
  chatGreeting: string;
}

const centerBox: React.CSSProperties = {
  minHeight: "100vh",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  background: "#07080c",
  color: "#e5e7eb",
  fontFamily: "Inter, system-ui, sans-serif",
  padding: 20,
  textAlign: "center",
};

export const GeneratedSite: React.FC = () => {
  const { slug } = useParams<{ slug: string }>();
  const site = useQuery(api.sites.getBySlug, slug ? { slug } : "skip");

  if (site === undefined) {
    return <div style={centerBox}>Loading…</div>;
  }
  if (site === null) {
    return (
      <div style={centerBox}>
        <div>
          <h1 style={{ fontSize: "1.4rem", marginBottom: 8 }}>
            Site not found
          </h1>
          <p style={{ color: "#8a99ad" }}>This link doesn't exist.</p>
        </div>
      </div>
    );
  }
  if (site.status === "processing") {
    return (
      <div style={centerBox}>
        <div>
          <div
            style={{
              width: 40,
              height: 40,
              border: "3px solid rgba(255,255,255,0.1)",
              borderTopColor: "#22c55e",
              borderRadius: "50%",
              margin: "0 auto 16px",
              animation: "spin 0.8s linear infinite",
            }}
          />
          <h1 style={{ fontSize: "1.2rem", marginBottom: 6 }}>{site.name}</h1>
          <p style={{ color: "#8a99ad" }}>{site.stage || "Building…"}</p>
          <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
        </div>
      </div>
    );
  }
  if (site.status === "failed") {
    return (
      <div style={centerBox}>
        <div>
          <h1 style={{ fontSize: "1.4rem", marginBottom: 8, color: "#f87171" }}>
            Build failed
          </h1>
          <p style={{ color: "#8a99ad", maxWidth: 480, margin: "0 auto" }}>
            {site.error || "Unknown error"}
          </p>
        </div>
      </div>
    );
  }

  // Ready.
  if (site.mode === "custom" || site.mode === "studio") {
    return (
      <CustomSite
        slug={site.slug}
        name={site.name}
        chat={site.content}
        studio={site.mode === "studio"}
      />
    );
  }
  if ((site.mode === "html" || site.mode === "local") && site.html) {
    // Pro builds store the site's accent + greeting so the widget matches.
    let chat: { themeColor?: string; chatGreeting?: string } = {};
    try {
      if (site.content) chat = JSON.parse(site.content);
    } catch {
      /* older sites have no chat theme */
    }
    return (
      <>
        <iframe
          title={site.name}
          srcDoc={site.html}
          // No allow-same-origin: generated pages can't reach this app's
          // origin. Popups are allowed so external/mailto links work.
          sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox"
          style={{
            position: "fixed",
            inset: 0,
            width: "100%",
            height: "100%",
            border: "none",
          }}
        />
        <SiteChatWidget
          slug={site.slug}
          greeting={chat.chatGreeting || undefined}
          themeColor={chat.themeColor || undefined}
        />
      </>
    );
  }

  if (site.mode === "template" && site.content) {
    let data: TemplateContent | null = null;
    try {
      data = JSON.parse(site.content) as TemplateContent;
    } catch {
      /* fall through */
    }
    if (!data) {
      return (
        <div style={centerBox}>
          <p>Site content could not be read.</p>
        </div>
      );
    }
    const accent = /^#[0-9a-f]{3,8}$/i.test(data.themeColor)
      ? data.themeColor
      : "#22c55e";
    return (
      <>
        <TemplateSite data={data} accent={accent} />
        <SiteChatWidget
          slug={site.slug}
          greeting={data.chatGreeting}
          themeColor={accent}
        />
      </>
    );
  }

  return <div style={centerBox}>Nothing to show yet.</div>;
};

// Studio pages keep visitor state (cart, theme, ...) between pages through
// the host, because the sandboxed frame has no storage of its own.
const STATE_KEYS = new Set(["cart", "wishlist", "theme", "lang", "cookie"]);
const MAX_STATE_CHARS = 20_000;
const KIT_URL = new URL(
  import.meta.env.BASE_URL + "studio-kit/",
  window.location.href,
).href;
const KIT_FILES = [
  "zyntral-fx.css",
  "zyntral-ui.css",
  "zyntral-fx.js",
  "zyntral-ui.js",
];

// The sandboxed (null-origin) frame may not load files from a local server
// (Chrome blocks it), so the host fetches the kit once and inlines it.
let kitPromise: Promise<Record<string, string>> | null = null;
function loadKit(): Promise<Record<string, string>> {
  kitPromise ??= Promise.all(
    KIT_FILES.map((f) =>
      fetch(KIT_URL + f).then((r) =>
        r.ok ? r.text() : Promise.reject(new Error(f)),
      ),
    ),
  )
    .then((t) => Object.fromEntries(KIT_FILES.map((f, i) => [f, t[i]])))
    .catch(() => ({})); // fall back to <script src>: content stays visible
  return kitPromise;
}
function inlineKit(html: string, kit: Record<string, string>): string {
  return html
    .replace(
      /<link rel="stylesheet" href="__ZKIT__\/([\w.-]+\.css)">/g,
      (m, f: string) =>
        kit[f] ? `<style>${kit[f].replace(/<\/style/gi, "<\\/style")}</style>` : m,
    )
    .replace(
      /<script src="__ZKIT__\/([\w.-]+\.js)"><\/script>/g,
      (m, f: string) =>
        kit[f]
          ? `<script>${kit[f].replace(/<\/script/gi, "<\\/script")}</script>`
          : m,
    )
    .split("__ZKIT__/")
    .join(KIT_URL);
}

// A custom site is a multi-file project. Each page is its own document; the
// page's links post a message asking to load another file.
const CustomSite: React.FC<{
  slug: string;
  name: string;
  chat?: string;
  studio?: boolean;
}> = ({ slug, name, chat, studio }) => {
  const [path, setPath] = useState("index.html");
  const customPage = useQuery(
    api.customBuild.getPage,
    studio ? "skip" : { slug, path },
  );
  const studioPage = useQuery(
    api.studioBuild.getPage,
    studio ? { slug, path } : "skip",
  );
  const page = studio ? studioPage : customPage;
  // Plain mutable object (not state updates): saving cart/theme must not re-render.
  const [state] = useState<Record<string, unknown>>(() => ({}));
  const [kit, setKit] = useState<Record<string, string> | null>(null);
  useEffect(() => {
    if (studio) loadKit().then(setKit);
  }, [studio]);
  // Keep showing the current page while the next one loads (or if a link
  // points at a file that does not exist).
  const [shown, setShown] = useState<{ src: string; html: string } | null>(
    null,
  );
  if (page?.html && (!studio || kit) && page.html !== shown?.src) {
    // State is read once per page load, so saving state never reloads the frame.
    const html = studio
      ? inlineKit(page.html, kit ?? {}).replace(
            "{}/*ZSTATE*/",
            // Function form: "$&" in a cart item name must stay literal.
            () => JSON.stringify(state).replace(/</g, "\\u003c"),
          )
      : page.html;
    setShown({ src: page.html, html });
  }
  const frame = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      if (e.source !== frame.current?.contentWindow) return;
      const d = e.data;
      if (d?.type === "zyntral:nav" && typeof d.path === "string") {
        setPath(d.path.slice(0, 80));
      } else if (
        d?.type === "zyntral:state" &&
        STATE_KEYS.has(d.key) &&
        typeof d.value === "string" &&
        d.value.length <= MAX_STATE_CHARS
      ) {
        try {
          state[d.key] = JSON.parse(d.value);
        } catch {
          /* ignore malformed state */
        }
      } else if (d?.type === "zyntral:error" && typeof d.message === "string") {
        console.warn("[site]", d.message.slice(0, 300));
      }
    };
    window.addEventListener("message", onMsg);
    return () => window.removeEventListener("message", onMsg);
  }, [state]);

  let theme: { themeColor?: string; chatGreeting?: string } = {};
  try {
    if (chat) theme = JSON.parse(chat);
  } catch {
    /* no chat theme */
  }

  if (shown === null) {
    return (
      <div style={centerBox}>
        {page === null ? "This site has no pages yet." : "Loading…"}
      </div>
    );
  }
  return (
    <>
      <iframe
        ref={frame}
        title={name}
        srcDoc={shown.html}
        // No allow-same-origin: generated code can't reach this app's origin.
        // Forms and modals are allowed because generated apps rely on them.
        sandbox="allow-scripts allow-forms allow-modals allow-popups allow-popups-to-escape-sandbox"
        style={{
          position: "fixed",
          inset: 0,
          width: "100%",
          height: "100%",
          border: "none",
          background: "#fff",
        }}
      />
      <SiteChatWidget
        slug={slug}
        greeting={theme.chatGreeting || undefined}
        themeColor={theme.themeColor || undefined}
      />
    </>
  );
};

const TemplateSite: React.FC<{ data: TemplateContent; accent: string }> = ({
  data,
  accent,
}) => {
  return (
    <div
      style={{
        minHeight: "100vh",
        background: "#07080c",
        color: "#e5e7eb",
        fontFamily: "Inter, system-ui, sans-serif",
        lineHeight: 1.6,
      }}
    >
      <header
        style={{
          padding: "18px 28px",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          borderBottom: "1px solid rgba(255,255,255,0.05)",
        }}
      >
        <div style={{ fontWeight: 800, fontSize: "1rem", color: accent }}>
          {data.name}
        </div>
        <div style={{ color: "#8a99ad", fontSize: "0.82rem" }}>
          {data.tagline}
        </div>
      </header>

      <section
        style={{
          padding: "80px 24px",
          textAlign: "center",
          maxWidth: 900,
          margin: "0 auto",
        }}
      >
        <h1
          style={{
            fontSize: "clamp(2rem, 5vw, 3.2rem)",
            lineHeight: 1.1,
            marginBottom: 16,
            fontWeight: 800,
          }}
        >
          {data.hero.title}
        </h1>
        <p style={{ color: "#8a99ad", fontSize: "1.05rem", marginBottom: 28 }}>
          {data.hero.subtitle}
        </p>
        <button
          style={{
            background: accent,
            color: "#000",
            border: "none",
            borderRadius: 999,
            padding: "12px 24px",
            fontWeight: 700,
            cursor: "pointer",
          }}
        >
          {data.hero.cta}
        </button>
      </section>

      <section style={section()}>
        <h2 style={h2()}>About</h2>
        <p style={{ color: "#cbd5e1", maxWidth: 760, margin: "0 auto" }}>
          {data.about}
        </p>
      </section>

      {data.features.length > 0 && (
        <section style={section()}>
          <h2 style={h2()}>Features</h2>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))",
              gap: 20,
              maxWidth: 1000,
              margin: "0 auto",
            }}
          >
            {data.features.map((f, i) => (
              <div
                key={i}
                style={{
                  background: "rgba(255,255,255,0.03)",
                  border: "1px solid rgba(255,255,255,0.06)",
                  borderRadius: 14,
                  padding: 20,
                }}
              >
                <h3
                  style={{
                    fontSize: "0.95rem",
                    marginBottom: 8,
                    color: accent,
                  }}
                >
                  {f.title}
                </h3>
                <p style={{ color: "#cbd5e1", fontSize: "0.88rem" }}>
                  {f.desc}
                </p>
              </div>
            ))}
          </div>
        </section>
      )}

      {data.faq.length > 0 && (
        <section style={section()}>
          <h2 style={h2()}>FAQ</h2>
          <div style={{ maxWidth: 760, margin: "0 auto" }}>
            {data.faq.map((f, i) => (
              <details
                key={i}
                style={{
                  background: "rgba(255,255,255,0.025)",
                  border: "1px solid rgba(255,255,255,0.05)",
                  borderRadius: 10,
                  padding: "12px 16px",
                  marginBottom: 10,
                }}
              >
                <summary style={{ cursor: "pointer", fontWeight: 600 }}>
                  {f.q}
                </summary>
                <p
                  style={{
                    marginTop: 10,
                    color: "#cbd5e1",
                    fontSize: "0.88rem",
                  }}
                >
                  {f.a}
                </p>
              </details>
            ))}
          </div>
        </section>
      )}

      <section style={section()}>
        <h2 style={h2()}>Contact</h2>
        <p style={{ color: "#cbd5e1", textAlign: "center" }}>{data.contact}</p>
      </section>

      <footer
        style={{
          padding: "24px",
          textAlign: "center",
          color: "#64748b",
          fontSize: "0.78rem",
          borderTop: "1px solid rgba(255,255,255,0.05)",
        }}
      >
        © {new Date().getFullYear()} {data.name}
      </footer>
    </div>
  );
};

const section = (): React.CSSProperties => ({
  padding: "60px 24px",
});
const h2 = (): React.CSSProperties => ({
  fontSize: "1.6rem",
  textAlign: "center",
  marginBottom: 24,
  fontWeight: 700,
});

export default GeneratedSite;
