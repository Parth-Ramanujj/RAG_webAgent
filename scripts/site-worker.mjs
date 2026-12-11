// Local site builder worker.
// Polls Convex for "local" build jobs, generates the site on THIS machine, and
// submits the HTML back. Plug in Antigravity CLI (or any tool) via SITE_GENERATOR_CMD.
//
// Run:  node scripts/site-worker.mjs
// Env:
//   CONVEX_URL        (optional) defaults to VITE_CONVEX_URL in .env.local or http://127.0.0.1:3210
//   WORKER_SECRET     (optional) must match `npx convex env set WORKER_SECRET ...` if you set one
//   SITE_GENERATOR_CMD(optional) shell command to generate the site; see WORKER.md.
//                     Gets $SITE_CONTEXT_FILE (prompt+docs) and must write $SITE_OUT_DIR/index.html.
//                     If unset, a built-in placeholder generator runs so you can test the pipeline.

import { ConvexHttpClient } from "convex/browser";
import { api } from "../convex/_generated/api.js";
import { spawn } from "node:child_process";
import { readFile, writeFile, mkdir, rm } from "node:fs/promises";
import { existsSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

function readConvexUrl() {
  if (process.env.CONVEX_URL) return process.env.CONVEX_URL;
  try {
    const env = readFileSync(join(ROOT, ".env.local"), "utf8");
    const m = env.match(/^VITE_CONVEX_URL=(.+)$/m);
    if (m) return m[1].trim();
  } catch {}
  return "http://127.0.0.1:3210";
}

const CONVEX_URL = readConvexUrl();
const SECRET = process.env.WORKER_SECRET || undefined;
const POLL_MS = 3000;

const client = new ConvexHttpClient(CONVEX_URL);

function builtInGenerator(context) {
  // Minimal placeholder so the pipeline is testable with zero config.
  // Replace by setting SITE_GENERATOR_CMD (e.g. Antigravity CLI). See WORKER.md.
  const esc = (s) =>
    s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const lines = context.split("\n");
  const title = (lines[0] || "Generated site").replace(/^#\s*/, "");
  const body = lines
    .slice(1)
    .map((l) => {
      if (l.startsWith("## ")) return `<h2>${esc(l.slice(3))}</h2>`;
      if (l.startsWith("# ")) return `<h1>${esc(l.slice(2))}</h1>`;
      return l.trim() ? `<p>${esc(l)}</p>` : "";
    })
    .join("\n");
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title><style>body{background:#07080c;color:#e5e7eb;font-family:Inter,system-ui,sans-serif;max-width:760px;margin:0 auto;padding:48px 20px;line-height:1.6}h1{color:#22c55e}h2{margin-top:32px;color:#8ab4ff}</style></head><body><h1>${esc(title)}</h1>${body}<footer style="margin-top:48px;color:#4b5563;font-size:.8rem">Built locally · placeholder generator. Set SITE_GENERATOR_CMD for Antigravity CLI.</footer></body></html>`;
}

async function runExternalGenerator(context) {
  const work = join(tmpdir(), `site-build-${Date.now()}`);
  const outDir = join(work, "out");
  await mkdir(outDir, { recursive: true });
  const ctxFile = join(work, "context.md");
  await writeFile(ctxFile, context, "utf8");

  // Paths arrive two ways so no shell-variable syntax is needed:
  //   1. env vars SITE_CONTEXT_FILE / SITE_OUT_DIR (read them in your script)
  //   2. appended as the last two CLI args: <your cmd> "<ctxFile>" "<outDir>"
  // (Windows cmd.exe does NOT expand $SITE_CONTEXT_FILE in the command string.)
  const cmd = `${process.env.SITE_GENERATOR_CMD} "${ctxFile}" "${outDir}"`;
  await new Promise((resolve, reject) => {
    let tail = "";
    const child = spawn(cmd, {
      shell: true,
      cwd: work,
      stdio: ["ignore", "pipe", "pipe"],
      env: { ...process.env, SITE_CONTEXT_FILE: ctxFile, SITE_OUT_DIR: outDir },
    });
    const grab = (buf) => {
      process.stdout.write(buf);
      tail = (tail + buf.toString()).slice(-600);
    };
    child.stdout.on("data", grab);
    child.stderr.on("data", grab);
    child.on("error", reject);
    child.on("exit", (code) =>
      code === 0
        ? resolve()
        : reject(new Error(`generator exited ${code}: ${tail.trim()}`)),
    );
  });

  const outFile = join(outDir, "index.html");
  if (!existsSync(outFile)) {
    throw new Error("generator did not write out/index.html");
  }
  const html = await readFile(outFile, "utf8");
  await rm(work, { recursive: true, force: true }).catch(() => {});
  return html;
}

async function generate(context) {
  if (process.env.SITE_GENERATOR_CMD) return runExternalGenerator(context);
  return builtInGenerator(context);
}

async function tick() {
  const job = await client.mutation(api.sites.claimLocalJob, { secret: SECRET });
  if (!job) return false;
  console.log(`[worker] building "${job.name}" (${job.slug})`);
  try {
    const html = await generate(job.context);
    await client.mutation(api.sites.submitLocalJob, {
      secret: SECRET,
      siteId: job.siteId,
      html,
    });
    console.log(`[worker] done: /site/${job.slug}`);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error(`[worker] failed: ${msg}`);
    await client.mutation(api.sites.failLocalJob, {
      secret: SECRET,
      siteId: job.siteId,
      error: msg,
    });
  }
  return true;
}

console.log(`[worker] polling ${CONVEX_URL}`);
console.log(
  process.env.SITE_GENERATOR_CMD
    ? `[worker] generator: ${process.env.SITE_GENERATOR_CMD}`
    : `[worker] generator: built-in placeholder (set SITE_GENERATOR_CMD for Antigravity)`,
);

// Loop forever; build back-to-back jobs, else sleep.
while (true) {
  let worked = false;
  try {
    worked = await tick();
  } catch (err) {
    console.error(`[worker] poll error:`, err.message || err);
  }
  if (!worked) await new Promise((r) => setTimeout(r, POLL_MS));
}
