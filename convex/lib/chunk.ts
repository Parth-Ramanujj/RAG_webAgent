// Pure text chunking. Splits on paragraph/sentence boundaries where possible,
// falls back to hard cut. No deps. shortcut: regex-only splitter; upgrade to
// a tokenizer-aware splitter when we add non-English docs or stricter budgets.
export function chunkText(text: string, size = 1000, overlap = 150): string[] {
  const clean = text.replace(/\r\n/g, "\n").trim();
  if (!clean) return [];
  if (clean.length <= size) return [clean];

  // Split into sentences/paragraphs first for cleaner boundaries.
  const pieces = clean
    .split(/(?<=[.!?])\s+|\n{2,}/)
    .map((s) => s.trim())
    .filter(Boolean);

  const chunks: string[] = [];
  let buf = "";
  for (const piece of pieces) {
    if (!buf) {
      buf = piece;
      continue;
    }
    if (buf.length + 1 + piece.length <= size) {
      buf += " " + piece;
    } else {
      chunks.push(buf);
      // Start next chunk with an overlap tail from the previous one.
      const tail = buf.slice(Math.max(0, buf.length - overlap));
      buf = (tail ? tail + " " : "") + piece;
      // A single huge sentence can still exceed size: hard-cut it.
      while (buf.length > size) {
        chunks.push(buf.slice(0, size));
        buf = buf.slice(size - overlap);
      }
    }
  }
  if (buf) chunks.push(buf);
  return chunks;
}

// Assert-based self-check (ponytail: new logic, tiny guard).
// Dev-only: run with `node --input-type=module -e "import('./convex/lib/chunk.js')"` after build,
// or call checkChunking() from a one-off script. Not wired into Convex runtime.
export function checkChunking(): void {
  const short = chunkText("hello world");
  if (short.length !== 1) throw new Error("short input should be one chunk");
  const long = chunkText("a".repeat(2500), 1000, 150);
  if (long.length < 3) throw new Error("long input should split");
  if (long.some((c) => !c)) throw new Error("no empty chunks");
}
