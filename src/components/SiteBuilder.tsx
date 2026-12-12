import React, { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";
import {
  Trash2,
  ExternalLink,
  FileText,
  Link as LinkIcon,
  FilePlus,
  Loader,
} from "lucide-react";
import type { Id } from "../../convex/_generated/dataModel";
import { StudioPlanPanel } from "./StudioPlanPanel";

type Mode = "studio" | "template" | "html" | "local" | "custom";

const MODE_LABELS: Record<Mode, string> = {
  studio: "Studio build — AI designs from your prompt (3D + motion) · Recommended",
  html: "Full website — multi-page (Pro)",
  custom: "Custom build — AI codes your prompt",
  template: "Quick one-page site",
  local: "Local generator (advanced)",
};
type TextSource = { kind: "text"; name: string; text: string };
type PdfSource = { kind: "pdf"; name: string; storageId: Id<"_storage"> };
type UrlSource = { kind: "url"; url: string };
type Source = TextSource | PdfSource | UrlSource;

const OWNER_KEY_NAME = "zyntral_site_owner_key";

function getOwnerKey(): string {
  // Local-only: a fixed key in .env.local makes every browser on this machine
  // show the same sites. Never set it on a hosted deployment (all visitors would share it).
  const fixed = import.meta.env.VITE_SITE_OWNER_KEY as string | undefined;
  if (fixed && fixed.length >= 8) return fixed;
  let k = localStorage.getItem(OWNER_KEY_NAME);
  if (!k) {
    k =
      typeof crypto !== "undefined" && crypto.randomUUID
        ? crypto.randomUUID()
        : Math.random().toString(36).slice(2) + Date.now().toString(36);
    localStorage.setItem(OWNER_KEY_NAME, k);
  }
  return k;
}

function siteUrl(slug: string): string {
  const isElectron = window.navigator.userAgent
    .toLowerCase()
    .includes("electron");
  const base = window.location.origin;
  return isElectron ? `${base}/#/site/${slug}` : `${base}/site/${slug}`;
}

export const SiteBuilder: React.FC = () => {
  const [ownerKey, setOwnerKey] = useState(getOwnerKey);
  const [keyInput, setKeyInput] = useState("");
  const [keyMsg, setKeyMsg] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [prompt, setPrompt] = useState("");
  const [mode, setMode] = useState<Mode>("studio");
  const [pastedText, setPastedText] = useState("");
  const [sources, setSources] = useState<Source[]>([]);
  const [urlInput, setUrlInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [lastSlug, setLastSlug] = useState<string | null>(null);
  const [panelId, setPanelId] = useState<Id<"sites"> | null>(null);

  const mySites = useQuery(api.sites.listMine, { ownerKey }) || [];
  const createSite = useMutation(api.sites.create);
  const removeSite = useMutation(api.sites.remove);
  const claimSites = useMutation(api.sites.claimSites);

  // Use the key from another browser here; this browser's sites move with it.
  const applyKey = async () => {
    const k = keyInput.trim();
    if (k.length < 8) return setKeyMsg("That key is too short.");
    try {
      const moved = await claimSites({ fromKey: ownerKey, toKey: k });
      localStorage.setItem(OWNER_KEY_NAME, k);
      setOwnerKey(k);
      setKeyInput("");
      setKeyMsg(`Done. This browser now uses that key${moved ? ` (${moved} site${moved > 1 ? "s" : ""} moved over)` : ""}.`);
    } catch (e) {
      setKeyMsg(e instanceof Error ? e.message : "Could not switch key.");
    }
  };
  const generateUploadUrl = useMutation(api.sites.generateUploadUrl);

  const addPastedText = () => {
    const t = pastedText.trim();
    if (!t) return;
    setSources((s) => [
      ...s,
      { kind: "text", name: `Pasted ${s.length + 1}`, text: t },
    ]);
    setPastedText("");
  };

  const addUrl = () => {
    const u = urlInput.trim();
    if (!u) return;
    if (!/^https?:\/\//i.test(u)) {
      setErr("URL must start with http:// or https://");
      return;
    }
    setErr(null);
    setSources((s) => [...s, { kind: "url", url: u }]);
    setUrlInput("");
  };

  const addFile = async (file: File) => {
    setErr(null);
    const isPdf = /\.pdf$/i.test(file.name) || file.type === "application/pdf";
    if (isPdf) {
      try {
        const url = await generateUploadUrl();
        const res = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/pdf" },
          body: file,
        });
        if (!res.ok) throw new Error(`Upload failed: ${res.status}`);
        const { storageId } = (await res.json()) as {
          storageId: Id<"_storage">;
        };
        setSources((s) => [...s, { kind: "pdf", name: file.name, storageId }]);
      } catch (e) {
        setErr(e instanceof Error ? e.message : "Upload failed");
      }
    } else {
      try {
        const text = await file.text();
        setSources((s) => [...s, { kind: "text", name: file.name, text }]);
      } catch {
        setErr("Could not read file");
      }
    }
  };

  const removeSource = (idx: number) =>
    setSources((s) => s.filter((_, i) => i !== idx));

  const handleBuild = async () => {
    setErr(null);
    // Auto-attach whatever is still typed in the paste box so the user never
    // has to remember the "Add pasted text" click.
    const extra: Source[] = pastedText.trim()
      ? [
          {
            kind: "text",
            name: `Pasted ${sources.length + 1}`,
            text: pastedText.trim(),
          },
        ]
      : [];
    const finalSources: Source[] = [...sources, ...extra];
    if (!prompt.trim() && finalSources.length === 0) {
      setErr("Type a prompt, paste text, or add a source.");
      return;
    }
    setBusy(true);
    try {
      const res = await createSite({
        ownerKey,
        name: name.trim() || "Untitled site",
        prompt:
          prompt.trim() || "Build a landing page from the provided sources.",
        mode,
        sources: finalSources,
      });
      setLastSlug(res.slug);
      if (mode === "studio") setPanelId(res.siteId);
      setSources([]);
      setPastedText("");
      setPrompt("");
      setName("");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Build failed");
    } finally {
      setBusy(false);
    }
  };

  const copyLink = async (slug: string) => {
    try {
      await navigator.clipboard.writeText(siteUrl(slug));
    } catch {
      /* ignore */
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
      <div style={card()}>
        <h3 style={h3()}>Prompt + documents → hosted RAG site</h3>
        <p style={muted()}>
          Describe what you want. Add sources (text, files, URLs). We'll build a
          knowledge base, generate the website, and give you a public link with
          a chatbot that answers from your data.
        </p>

        <label style={label()}>Site name</label>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Acme Support Hub"
          style={input()}
        />

        <label style={label()}>Prompt</label>
        <textarea
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          rows={4}
          placeholder="A landing page for a vegan bakery in Mumbai with FAQ and contact info."
          style={{ ...input(), minHeight: 100, resize: "vertical" }}
        />

        <label style={label()}>Site style</label>
        <div
          style={{
            display: "flex",
            gap: 10,
            marginBottom: 8,
            flexWrap: "wrap",
          }}
        >
          {(["studio", "html", "custom", "template", "local"] as Mode[]).map((m) => (
            <button
              key={m}
              onClick={() => setMode(m)}
              style={{
                flex: "1 1 160px",
                background: mode === m ? "rgba(34,197,94,0.15)" : "transparent",
                border:
                  mode === m
                    ? "1px solid #22c55e"
                    : "1px solid rgba(255,255,255,0.08)",
                color: mode === m ? "#22c55e" : "#8a99ad",
                padding: "10px 14px",
                borderRadius: 10,
                cursor: "pointer",
                fontSize: "0.82rem",
                fontWeight: 600,
              }}
            >
              {MODE_LABELS[m]}
            </button>
          ))}
        </div>
        {mode === "studio" && (
          <div style={{ ...muted(), fontSize: "0.72rem", marginBottom: 20 }}>
            AI writes a plan you can review for 60 seconds, then designs the
            brand and codes every page with our tested 3D, motion and
            interaction kits (menus, forms, cart, booking, pricing…). Every
            page is checked and repaired, so nothing ships broken. Takes a few
            minutes.
          </div>
        )}
        {mode === "html" && (
          <div style={{ ...muted(), fontSize: "0.72rem", marginBottom: 20 }}>
            AI plans the site, writes 3–5 pages from your data, and renders them
            in a polished responsive design with the chatbot built in. Takes
            about a minute.
          </div>
        )}
        {mode === "custom" && (
          <div style={{ ...muted(), fontSize: "0.72rem", marginBottom: 20 }}>
            Works like a coding agent: AI plans the project, writes its own
            design and code, and builds whatever you describe — a site, an app,
            a game — with as many pages as you ask for (up to 100). Big projects
            take several minutes.
          </div>
        )}
        {mode === "local" && (
          <div style={{ ...muted(), fontSize: "0.72rem", marginBottom: 20 }}>
            Builds on your machine with your own generator command. The worker
            must be running: <code>node scripts/site-worker.mjs</code>. See
            WORKER.md.
          </div>
        )}

        <label style={label()}>Sources ({sources.length}/5)</label>
        {sources.length === 0 && (
          <div style={{ ...muted(), marginBottom: 10 }}>
            No sources yet. Add at least one below.
          </div>
        )}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: 6,
            marginBottom: 14,
          }}
        >
          {sources.map((s, i) => (
            <div
              key={i}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 10,
                padding: "8px 12px",
                background: "rgba(255,255,255,0.03)",
                border: "1px solid rgba(255,255,255,0.05)",
                borderRadius: 8,
                fontSize: "0.82rem",
              }}
            >
              {s.kind === "text" && <FileText size={14} />}
              {s.kind === "pdf" && <FilePlus size={14} />}
              {s.kind === "url" && <LinkIcon size={14} />}
              <span style={{ flex: 1, color: "#e5e7eb" }}>
                {s.kind === "url" ? s.url : s.name}
                <span style={{ color: "#64748b", marginLeft: 8 }}>
                  ({s.kind})
                </span>
              </span>
              <button
                onClick={() => removeSource(i)}
                style={iconBtn()}
                aria-label="Remove"
              >
                <Trash2 size={14} />
              </button>
            </div>
          ))}
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
            gap: 14,
            marginBottom: 14,
          }}
        >
          <div>
            <label style={label()}>Paste text</label>
            <textarea
              value={pastedText}
              onChange={(e) => setPastedText(e.target.value)}
              rows={3}
              placeholder="Paste anything about your product, FAQ, policies…"
              style={{ ...input(), minHeight: 80, resize: "vertical" }}
            />
            <button onClick={addPastedText} style={secondaryBtn()}>
              + Add pasted text
            </button>
          </div>

          <div>
            <label style={label()}>Upload file (.txt, .md, .pdf)</label>
            <input
              type="file"
              accept=".txt,.md,.pdf,text/plain,text/markdown,application/pdf"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) addFile(f);
                e.target.value = "";
              }}
              style={{ ...input(), padding: 8, cursor: "pointer" }}
            />
            <div style={{ ...muted(), fontSize: "0.72rem", marginTop: 6 }}>
              PDFs are parsed server-side.
            </div>
          </div>

          <div>
            <label style={label()}>Website URL</label>
            <input
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="https://example.com/about"
              style={input()}
            />
            <button onClick={addUrl} style={secondaryBtn()}>
              + Add URL
            </button>
          </div>
        </div>

        {err && (
          <div
            style={{
              color: "#f87171",
              fontSize: "0.82rem",
              marginBottom: 10,
            }}
          >
            {err}
          </div>
        )}

        <button
          onClick={handleBuild}
          disabled={busy}
          style={{
            background: "#22c55e",
            color: "#000",
            border: "none",
            borderRadius: 10,
            padding: "12px 20px",
            fontWeight: 700,
            cursor: busy ? "not-allowed" : "pointer",
            opacity: busy ? 0.6 : 1,
            display: "inline-flex",
            alignItems: "center",
            gap: 8,
          }}
        >
          {busy && <Loader size={14} className="spin" />}
          {busy ? "Starting build…" : "Build site"}
        </button>

        {lastSlug && (
          <div
            style={{
              marginTop: 16,
              padding: 14,
              background: "rgba(34,197,94,0.08)",
              border: "1px solid rgba(34,197,94,0.3)",
              borderRadius: 10,
              fontSize: "0.85rem",
            }}
          >
            Build queued.{" "}
            <a
              href={siteUrl(lastSlug)}
              target="_blank"
              rel="noreferrer"
              style={{ color: "#22c55e", fontWeight: 700 }}
            >
              Open site →
            </a>
          </div>
        )}
        {panelId && <StudioPlanPanel ownerKey={ownerKey} siteId={panelId} />}
      </div>

      <div style={card()}>
        <h3 style={h3()}>My sites ({mySites.length})</h3>
        <div style={{ ...muted(), marginBottom: 12 }}>
          Your sites are saved on the server under this browser's site key. To see the same sites in
          another browser (or the desktop app), copy the key here and paste it there.
          <div style={{ display: "flex", gap: 8, marginTop: 8, flexWrap: "wrap" }}>
            <code style={{ ...input(), flex: "1 1 220px", fontSize: "0.72rem", overflow: "hidden" }}>{ownerKey}</code>
            <button style={{ ...iconBtn(), width: "auto", padding: "0 10px" }} onClick={() => navigator.clipboard.writeText(ownerKey)}>
              Copy key
            </button>
          </div>
          <div style={{ display: "flex", gap: 8, marginTop: 8, flexWrap: "wrap" }}>
            <input
              style={{ ...input(), flex: "1 1 220px" }}
              value={keyInput}
              onChange={(e) => setKeyInput(e.target.value)}
              placeholder="Paste a site key from another browser"
              aria-label="Site key from another browser"
            />
            <button style={{ ...iconBtn(), width: "auto", padding: "0 10px" }} onClick={applyKey} disabled={!keyInput.trim()}>
              Use this key
            </button>
          </div>
          {keyMsg && <div style={{ marginTop: 6 }}>{keyMsg}</div>}
        </div>
        {mySites.length === 0 && (
          <div style={muted()}>Nothing yet. Build one above.</div>
        )}
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {mySites.map((s) => (
            <div
              key={s._id}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 12,
                padding: "10px 14px",
                background: "rgba(255,255,255,0.03)",
                border: "1px solid rgba(255,255,255,0.05)",
                borderRadius: 10,
              }}
            >
              <div style={{ flex: 1 }}>
                <div
                  style={{
                    fontSize: "0.9rem",
                    color: "#e5e7eb",
                    fontWeight: 600,
                  }}
                >
                  {s.name}
                </div>
                <div style={{ fontSize: "0.72rem", color: "#8a99ad" }}>
                  /{s.slug} • {s.mode} •{" "}
                  <span
                    style={{
                      color:
                        s.status === "ready"
                          ? "#22c55e"
                          : s.status === "failed"
                            ? "#f87171"
                            : "#fbbf24",
                    }}
                  >
                    {s.status}
                    {s.status === "processing" ? ` — ${s.stage}` : ""}
                  </span>
                  {s.status === "failed" && s.error ? ` (${s.error})` : ""}
                </div>
              </div>
              <a
                href={siteUrl(s.slug)}
                target="_blank"
                rel="noreferrer"
                title="Open"
                style={iconBtn()}
              >
                <ExternalLink size={14} />
              </a>
              {s.mode === "studio" && (
                <button
                  onClick={() => setPanelId(s._id)}
                  style={{ ...iconBtn(), width: "auto", padding: "0 8px", fontSize: "0.72rem" }}
                  title="Plan and fallback pages"
                >
                  plan
                </button>
              )}
              <button
                onClick={() => copyLink(s.slug)}
                style={{
                  ...iconBtn(),
                  width: "auto",
                  padding: "0 8px",
                  fontSize: "0.72rem",
                }}
                title="Copy link"
              >
                copy
              </button>
              <button
                onClick={() => {
                  if (confirm("Delete this site?")) {
                    removeSite({ ownerKey, siteId: s._id });
                  }
                }}
                style={iconBtn()}
                aria-label="Delete"
              >
                <Trash2 size={14} />
              </button>
            </div>
          ))}
        </div>
      </div>

      <style>{`.spin{animation:spin 0.8s linear infinite}@keyframes spin{to{transform:rotate(360deg)}}`}</style>
    </div>
  );
};

// --- tiny style helpers (matches surrounding workspace look) ---
const card = (): React.CSSProperties => ({
  background: "rgba(255,255,255,0.015)",
  border: "1px solid rgba(255,255,255,0.05)",
  borderRadius: 16,
  padding: 24,
});
const h3 = (): React.CSSProperties => ({
  fontSize: "1rem",
  color: "#ffffff",
  marginBottom: 8,
  fontWeight: 700,
});
const muted = (): React.CSSProperties => ({
  color: "#8a99ad",
  fontSize: "0.82rem",
  marginBottom: 16,
});
const label = (): React.CSSProperties => ({
  display: "block",
  fontSize: "0.72rem",
  textTransform: "uppercase",
  letterSpacing: 1,
  color: "#8a99ad",
  fontWeight: 700,
  marginBottom: 6,
  marginTop: 8,
});
const input = (): React.CSSProperties => ({
  width: "100%",
  background: "rgba(255,255,255,0.03)",
  border: "1px solid rgba(255,255,255,0.08)",
  borderRadius: 8,
  padding: "10px 12px",
  color: "#e5e7eb",
  fontSize: "0.88rem",
  outline: "none",
  marginBottom: 10,
  fontFamily: "inherit",
});
const secondaryBtn = (): React.CSSProperties => ({
  background: "transparent",
  border: "1px solid rgba(255,255,255,0.08)",
  color: "#cbd5e1",
  borderRadius: 8,
  padding: "6px 12px",
  cursor: "pointer",
  fontSize: "0.78rem",
});
const iconBtn = (): React.CSSProperties => ({
  width: 28,
  height: 28,
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  background: "transparent",
  border: "1px solid rgba(255,255,255,0.08)",
  color: "#cbd5e1",
  borderRadius: 6,
  cursor: "pointer",
  textDecoration: "none",
});

export default SiteBuilder;
