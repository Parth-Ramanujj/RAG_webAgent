import React, { useState, useRef, useEffect } from "react";
import { useAction } from "convex/react";
import { api } from "../../convex/_generated/api";
import { MessageSquare, X, Send, Bot } from "lucide-react";

const dot = (delay: number): React.CSSProperties => ({
  width: 7,
  height: 7,
  borderRadius: "50%",
  background: "#8a99ad",
  animation: "chatDot 1s infinite ease-in-out",
  animationDelay: `${delay}s`,
  display: "inline-block",
});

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

  // Buttons inside a generated site (sandboxed iframe) open the chat by
  // posting this message; it can only open the panel and prefill the input.
  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      if (e.data?.type !== "zyntral:open-chat") return;
      setOpen(true);
      if (typeof e.data.question === "string" && e.data.question) {
        setInput(e.data.question.slice(0, 300));
      }
    };
    window.addEventListener("message", onMsg);
    return () => window.removeEventListener("message", onMsg);
  }, []);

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
              padding: "14px 16px",
              borderBottom: "1px solid rgba(255,255,255,0.06)",
              background:
                "linear-gradient(135deg, rgba(255,255,255,0.04), rgba(255,255,255,0.01))",
              display: "flex",
              alignItems: "center",
              gap: 10,
            }}
          >
            <div
              style={{
                width: 30,
                height: 30,
                borderRadius: "50%",
                background: accent,
                color: "#000",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
              }}
            >
              <Bot size={16} />
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontWeight: 700, fontSize: "0.9rem" }}>
                Site assistant
              </div>
              <div
                style={{
                  fontSize: "0.68rem",
                  color: "#8a99ad",
                  display: "flex",
                  alignItems: "center",
                  gap: 4,
                }}
              >
                <span
                  style={{
                    width: 6,
                    height: 6,
                    borderRadius: "50%",
                    background: "#22c55e",
                    display: "inline-block",
                  }}
                />
                Online · grounded on this site
              </div>
            </div>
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
                  maxWidth: "88%",
                  background:
                    m.role === "user" ? accent : "rgba(255,255,255,0.05)",
                  color: m.role === "user" ? "#000" : "#e5e7eb",
                  padding: "10px 14px",
                  borderRadius: 14,
                  borderBottomRightRadius: m.role === "user" ? 4 : 14,
                  borderBottomLeftRadius: m.role === "user" ? 14 : 4,
                  fontSize: "0.88rem",
                  lineHeight: 1.5,
                  whiteSpace: "pre-wrap",
                  wordBreak: "break-word",
                  boxShadow:
                    m.role === "user"
                      ? "0 2px 8px rgba(0,0,0,0.2)"
                      : "0 1px 2px rgba(0,0,0,0.15)",
                }}
              >
                {m.text}
                {m.sources && m.sources.length > 0 && (
                  <div
                    style={{
                      marginTop: 8,
                      display: "flex",
                      flexWrap: "wrap",
                      gap: 4,
                    }}
                  >
                    {m.sources.map((s, si) => (
                      <span
                        key={si}
                        style={{
                          fontSize: "0.65rem",
                          padding: "2px 8px",
                          borderRadius: 999,
                          background:
                            m.role === "user"
                              ? "rgba(0,0,0,0.12)"
                              : "rgba(255,255,255,0.06)",
                          color: m.role === "user" ? "#000" : "#cbd5e1",
                          maxWidth: 160,
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                        title={s}
                      >
                        {s}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            ))}
            {loading && (
              <div
                style={{
                  alignSelf: "flex-start",
                  background: "rgba(255,255,255,0.05)",
                  padding: "10px 14px",
                  borderRadius: 14,
                  borderBottomLeftRadius: 4,
                  display: "flex",
                  gap: 4,
                }}
              >
                <span className="dot" style={dot(0)} />
                <span className="dot" style={dot(0.15)} />
                <span className="dot" style={dot(0.3)} />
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
      <style>{`@keyframes chatDot{0%,80%,100%{transform:translateY(0);opacity:.4}40%{transform:translateY(-4px);opacity:1}}`}</style>
    </>
  );
};

export default SiteChatWidget;
