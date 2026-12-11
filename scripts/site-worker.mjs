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
//   SITE_VISUAL_QA=1  (optional) check finished Studio sites in a headless browser
//                     (needs the "playwright" package; skipped silently without it).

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

// --- Visual QA for Studio sites -------------------------------------------
// Loads every page at desktop and phone width and reports: horizontal
// overflow, script errors, and a hero that is not visible within 1 s.
// Failing pages get one rebuild with the notes in their prompt.
let playwright = null;
if (process.env.SITE_VISUAL_QA === "1") {
  playwright = await import("playwright").catch(() => null);
  console.log(playwright ? "[qa] visual QA on" : "[qa] playwright not installed: visual QA skipped");
}

function inlineKit(html) {
  const kit = (f) => readFileSync(join(ROOT, "public", "studio-kit", f), "utf8");
  return html
    .replace(/<link rel="stylesheet" href="__ZKIT__\/([\w.-]+\.css)">/g, (_, f) => `<style>${kit(f)}</style>`)
    .replace(/<script src="__ZKIT__\/([\w.-]+\.js)"><\/script>/g, (_, f) => `<script>${kit(f)}</script>`)
    .replace("{}/*ZSTATE*/", "{}");
}

export async function checkPage(browser, html) {
  const notes = [];
  for (const [label, width, height] of [["desktop", 1280, 800], ["phone", 390, 844]]) {
    const page = await browser.newPage({ viewport: { width, height } });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
    try {
      // Generated code runs with no network: it may only use what is inlined.
      await page.route("**/*", (r) => (/^https:\/\/fonts\.(googleapis|gstatic)\.com\//.test(r.request().url()) ? r.continue() : r.abort()));
      await page.setContent(inlineKit(html), { waitUntil: "load", timeout: 15000 });
      await page.waitForTimeout(1000);
      const r = await page.evaluate(() => {
        const W = innerWidth;
        const off = [...document.querySelectorAll("main *, footer *")].filter((e) => {
          const b = e.getBoundingClientRect();
          return b.width > 0 && b.right > W + 2 && !e.closest('[data-fx~="marquee"],[data-fx~="hscroll"],.zfx-w');
        });
        const hero = document.querySelector("main > :first-child");
        const hb = hero && hero.getBoundingClientRect();
        const heroOk = !!hero && hb.top < innerHeight && hb.height > 40 && hero.innerText.trim().length > 0 &&
          parseFloat(getComputedStyle(hero.querySelector("h1,h2") || hero).opacity) > 0.3;
        return {
          off: off.slice(0, 3).map((e) => `<${e.tagName.toLowerCase()} class="${(e.className && e.className.baseVal === undefined ? e.className : "").slice(0, 40)}">`),
          heroOk,
        };
      });
      if (r.off.length) notes.push(`${label}: content wider than the screen (${r.off.join(", ")}); make it fit ${width}px`);
      if (!r.heroOk) notes.push(`${label}: the first section is not visible within 1 second; keep it readable without waiting for animations`);
      if (errors.length) notes.push(`${label}: script errors: ${[...new Set(errors)].slice(0, 2).join(" | ").slice(0, 200)}`);
    } catch (e) {
      notes.push(`${label}: page failed to load (${String(e.message).slice(0, 120)})`);
    } finally {
      await page.close();
    }
  }
  return notes.join("; ");
}

async function qaTick() {
  if (!playwright) return false;
  const job = await client.mutation(api.studioBuild.claimQaJob, { secret: SECRET });
  if (!job) return false;
  console.log(`[qa] checking ${job.slug} (${job.paths.length} pages)`);
  const browser = await playwright.chromium.launch();
  const results = [];
  try {
    for (const path of job.paths) {
      const page = await client.query(api.studioBuild.getPage, { slug: job.slug, path });
      if (!page) continue;
      const notes = await checkPage(browser, page.html);
      if (notes) console.log(`[qa]   ${path}: ${notes}`);
      results.push({ path, notes });
    }
  } finally {
    await browser.close();
  }
  const redo = await client.mutation(api.studioBuild.reportQa, { secret: SECRET, siteId: job.siteId, results });
  console.log(`[qa] ${job.slug}: ${redo ? `${redo} page(s) sent back for fixing` : "all pages passed"}`);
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
    worked = (await tick()) || (await qaTick());
  } catch (err) {
    console.error(`[worker] poll error:`, err.message || err);
  }
  if (!worked) await new Promise((r) => setTimeout(r, POLL_MS));
}
