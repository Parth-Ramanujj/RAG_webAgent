import React, { useState, useRef, useEffect } from "react";
import { useAction } from "convex/react";
import { api } from "../../convex/_generated/api";
import { MessageSquare, X, Send } from "lucide-react";

interface Message {
  role: "user" | "assistant";
  text: string;
  sources?: string[];
}

export const SiteChatWidget: React.FC<{
  slug: string;
  greeting?: string;
  themeColor?: string;
}> = ({ slug, greeting, themeColor }) => {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [messages, setMessages] = useState<Message[]>(
    greeting ? [{ role: "assistant", text: greeting }] : [],
  );
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const ask = useAction(api.siteBuilder.chat);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading]);

  const accent = themeColor || "#22c55e";

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = input.trim();
    if (!q || loading) return;
    setErr(null);
    setInput("");
    const next = [...messages, { role: "user" as const, text: q }];
    setMessages(next);
    setLoading(true);
    try {
      const history = next
        .slice(-7, -1)
        .map((m) => ({ role: m.role, text: m.text }));
      const res = await ask({ slug, question: q, history });
      setMessages((m) => [
        ...m,
        { role: "assistant", text: res.answer, sources: res.sources },
      ]);
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : "Chat failed";
      setErr(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <button
        onClick={() => setOpen((o) => !o)}
        aria-label={open ? "Close chat" : "Open chat"}
        style={{
          position: "fixed",
          bottom: 20,
          right: 20,
          width: 56,
          height: 56,
          borderRadius: "50%",
          border: "none",
          background: accent,
          color: "#000",
          boxShadow: "0 8px 24px rgba(0,0,0,0.35)",
          cursor: "pointer",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          zIndex: 10000,
        }}
      >
        {open ? <X size={22} /> : <MessageSquare size={22} />}
      </button>

      {open && (
        <div
          style={{
            position: "fixed",
            bottom: 90,
            right: 20,
            width: "min(380px, calc(100vw - 40px))",
            height: "min(540px, calc(100vh - 140px))",
            background: "#0b0d12",
            border: "1px solid rgba(255,255,255,0.08)",
            borderRadius: 16,
            boxShadow: "0 16px 48px rgba(0,0,0,0.45)",
            display: "flex",
            flexDirection: "column",
            overflow: "hidden",
            zIndex: 10000,
            fontFamily: "Inter, system-ui, sans-serif",
            color: "#e5e7eb",
          }}
        >
          <div
            style={{
              padding: "12px 16px",
              borderBottom: "1px solid rgba(255,255,255,0.06)",
              fontWeight: 700,
              fontSize: "0.9rem",
              background: "rgba(255,255,255,0.02)",
            }}
          >
            Chat with this site
          </div>

          <div
            style={{
              flex: 1,
              padding: 14,
              overflowY: "auto",
              display: "flex",
              flexDirection: "column",
              gap: 10,
            }}
          >
            {messages.length === 0 && (
              <div style={{ color: "#8a99ad", fontSize: "0.82rem" }}>
                Ask anything about the content of this site.
              </div>
            )}
            {messages.map((m, i) => (
              <div
                key={i}
                style={{
                  alignSelf: m.role === "user" ? "flex-end" : "flex-start",
                  maxWidth: "85%",
                  background:
                    m.role === "user" ? accent : "rgba(255,255,255,0.05)",
                  color: m.role === "user" ? "#000" : "#e5e7eb",
                  padding: "8px 12px",
                  borderRadius: 12,
                  fontSize: "0.85rem",
                  lineHeight: 1.45,
                  whiteSpace: "pre-wrap",
                  wordBreak: "break-word",
                }}
              >
                {m.text}
                {m.sources && m.sources.length > 0 && (
                  <div
                    style={{
                      marginTop: 6,
                      fontSize: "0.68rem",
                      opacity: 0.7,
                    }}
                  >
                    Sources: {m.sources.join(", ")}
                  </div>
                )}
              </div>
            ))}
            {loading && (
              <div style={{ color: "#8a99ad", fontSize: "0.78rem" }}>
                Thinking…
              </div>
            )}
            {err && (
              <div style={{ color: "#f87171", fontSize: "0.78rem" }}>{err}</div>
            )}
            <div ref={endRef} />
          </div>

          <form
            onSubmit={handleSend}
            style={{
              display: "flex",
              gap: 8,
              padding: 10,
              borderTop: "1px solid rgba(255,255,255,0.06)",
              background: "rgba(0,0,0,0.2)",
            }}
          >
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask a question…"
              style={{
                flex: 1,
                background: "rgba(255,255,255,0.04)",
                border: "1px solid rgba(255,255,255,0.08)",
                borderRadius: 10,
                padding: "8px 12px",
                color: "#e5e7eb",
                fontSize: "0.85rem",
                outline: "none",
              }}
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              style={{
                background: accent,
                color: "#000",
                border: "none",
                borderRadius: 10,
                padding: "0 14px",
                cursor: loading || !input.trim() ? "not-allowed" : "pointer",
                opacity: loading || !input.trim() ? 0.5 : 1,
                display: "flex",
                alignItems: "center",
              }}
            >
              <Send size={16} />
            </button>
          </form>
        </div>
      )}
    </>
  );
};

export default SiteChatWidget;
