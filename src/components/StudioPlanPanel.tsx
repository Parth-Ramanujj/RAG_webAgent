import React, { useEffect, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";

type Motion = "none" | "subtle" | "rich" | "cinematic";
type EditPage = { path: string; title: string; inNav: boolean };

// Studio build: review the AI's plan (60 s, then the build continues on its
// own) and, once ready, retry pages that had to use a fallback.
export const StudioPlanPanel: React.FC<{
  ownerKey: string;
  siteId: Id<"sites">;
}> = ({ ownerKey, siteId }) => {
  const spec = useQuery(api.studioBuild.getSpec, { ownerKey, siteId });
  const approve = useMutation(api.studioBuild.approvePlan);
  const retry = useMutation(api.studioBuild.retryFallbackPages);
  const [pages, setPages] = useState<EditPage[] | null>(null);
  const [motion, setMotion] = useState<Motion | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const reviewing = spec?.phase === "review";
  useEffect(() => {
    if (!reviewing) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [reviewing]);

  if (!spec) return null;
  const list: EditPage[] =
    pages ??
    spec.pages.map(({ path, title, inNav }) => ({ path, title, inNav }));
  const level = (motion ?? spec.motionLevel) as Motion;
  const left = Math.max(0, Math.ceil((spec.reviewUntil - now) / 1000));
  const edit = (i: number, patch: Partial<EditPage>) =>
    setPages(list.map((p, j) => (j === i ? { ...p, ...patch } : p)));

  const build = async () => {
    setBusy(true);
    try {
      const ok = await approve({
        ownerKey,
        siteId,
        pages: list,
        motionLevel: level,
      });
      setMsg(
        ok
          ? "Building with your changes."
          : "The build had already started with the original plan.",
      );
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Could not start the build");
    } finally {
      setBusy(false);
    }
  };

  if (reviewing) {
    return (
      <div style={box}>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            gap: 12,
            flexWrap: "wrap",
          }}
        >
          <strong style={{ color: "#e5e7eb" }}>
            Review the plan · {spec.siteType} · {list.length} pages
          </strong>
          <span style={{ color: "#fbbf24", fontSize: "0.8rem" }}>
            Builds automatically in {left}s
          </span>
        </div>
        <p
          style={{
            color: "#8a99ad",
            fontSize: "0.78rem",
            margin: "6px 0 12px",
          }}
        >
          Style: {spec.style}
        </p>
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: 6,
            maxHeight: 280,
            overflowY: "auto",
          }}
        >
          {list.map((p, i) => (
            <div
              key={i}
              style={{ display: "flex", gap: 8, alignItems: "center" }}
            >
              <input
                value={p.title}
                onChange={(e) => edit(i, { title: e.target.value })}
                aria-label={`Title of ${p.path}`}
                style={{ ...field, flex: 1 }}
              />
              <code
                style={{ color: "#8a99ad", fontSize: "0.72rem", minWidth: 120 }}
              >
                {p.path}
              </code>
              <label
                style={{
                  color: "#8a99ad",
                  fontSize: "0.72rem",
                  display: "flex",
                  gap: 4,
                }}
              >
                <input
                  type="checkbox"
                  checked={p.inNav}
                  onChange={(e) => edit(i, { inNav: e.target.checked })}
                />
                menu
              </label>
              <button
                onClick={() => setPages(list.filter((_, j) => j !== i))}
                disabled={i === 0}
                aria-label={`Remove ${p.title}`}
                style={{ ...small, opacity: i === 0 ? 0.3 : 1 }}
              >
                ✕
              </button>
            </div>
          ))}
        </div>
        <div
          style={{
            display: "flex",
            gap: 10,
            marginTop: 12,
            flexWrap: "wrap",
            alignItems: "center",
          }}
        >
          <button
            onClick={() =>
              setPages([
                ...list,
                {
                  path: `page-${list.length + 1}`,
                  title: "New page",
                  inNav: true,
                },
              ])
            }
            style={small}
          >
            + Add page
          </button>
          <label style={{ color: "#8a99ad", fontSize: "0.78rem" }}>
            Motion{" "}
            <select
              value={level}
              onChange={(e) => setMotion(e.target.value as Motion)}
              style={field}
            >
              <option value="none">None</option>
              <option value="subtle">Subtle</option>
              <option value="rich">Rich</option>
              <option value="cinematic">Cinematic 3D</option>
            </select>
          </label>
          <button onClick={build} disabled={busy} style={primary}>
            {busy ? "Starting…" : "Build"}
          </button>
        </div>
        {msg && (
          <p style={{ color: "#8a99ad", fontSize: "0.78rem", marginTop: 8 }}>
            {msg}
          </p>
        )}
      </div>
    );
  }

  if (spec.phase === "done" && spec.fallbackPages.length > 0) {
    const n = spec.fallbackPages.length;
    return (
      <div style={box}>
        <span style={{ color: "#fbbf24", fontSize: "0.82rem" }}>
          {n} page{n > 1 ? "s" : ""} used a simpler fallback:{" "}
          {spec.fallbackPages.map((p) => p.path).join(", ")}
        </span>{" "}
        <button
          onClick={async () => {
            setBusy(true);
            try {
              const k = await retry({ ownerKey, siteId });
              setMsg(
                k
                  ? `Retrying ${k} page${k > 1 ? "s" : ""}…`
                  : "Nothing to retry.",
              );
            } finally {
              setBusy(false);
            }
          }}
          disabled={busy}
          style={primary}
        >
          Retry these pages
        </button>
        {msg && (
          <p style={{ color: "#8a99ad", fontSize: "0.78rem", marginTop: 8 }}>
            {msg}
          </p>
        )}
      </div>
    );
  }
  return null;
};

const box: React.CSSProperties = {
  marginTop: 12,
  padding: 14,
  background: "rgba(251,191,36,0.06)",
  border: "1px solid rgba(251,191,36,0.3)",
  borderRadius: 10,
};
const field: React.CSSProperties = {
  background: "rgba(0,0,0,0.3)",
  border: "1px solid rgba(255,255,255,0.1)",
  borderRadius: 8,
  color: "#e5e7eb",
  padding: "6px 8px",
  fontSize: "0.8rem",
};
const small: React.CSSProperties = {
  background: "transparent",
  border: "1px solid rgba(255,255,255,0.12)",
  borderRadius: 8,
  color: "#cbd5e1",
  padding: "5px 10px",
  cursor: "pointer",
  fontSize: "0.78rem",
};
const primary: React.CSSProperties = {
  background: "#22c55e",
  color: "#000",
  border: "none",
  borderRadius: 8,
  padding: "7px 16px",
  fontWeight: 700,
  cursor: "pointer",
  fontSize: "0.82rem",
};
