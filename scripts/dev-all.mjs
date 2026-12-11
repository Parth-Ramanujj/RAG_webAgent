// One command to run the whole project: Convex backend + web app + site worker.
//   npm run dev
// Ctrl+C stops everything. A Convex backend that is already running is reused.

import { spawn, execSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const LOCAL = "http://127.0.0.1:3210";
const children = [];
let stopping = false;

// Read on every call: `convex dev` writes .env.local on its first run.
function convexUrl() {
  try {
    const m = readFileSync(join(ROOT, ".env.local"), "utf8").match(
      /^VITE_CONVEX_URL=(.+)$/m,
    );
    if (m) return m[1].trim();
  } catch {}
  return LOCAL;
}

const isUp = (url) =>
  fetch(`${url}/version`, { signal: AbortSignal.timeout(2000) })
    .then((r) => r.ok)
    .catch(() => false);

function stopAll(code) {
  if (stopping) return;
  stopping = true;
  for (const c of children) {
    if (c.exitCode !== null) continue;
    try {
      // Windows: the child is a shell, so kill its whole process tree.
      if (process.platform === "win32") {
        execSync(`taskkill /pid ${c.pid} /T /F`, { stdio: "ignore" });
      } else {
        c.kill("SIGTERM");
      }
    } catch {}
  }
  process.exit(code);
}

function run(name, command, { critical = true } = {}) {
  console.log(`[dev] starting ${name}: ${command}`);
  const child = spawn(command, { cwd: ROOT, shell: true, stdio: "inherit" });
  children.push(child);
  child.on("exit", (code) => {
    if (stopping) return;
    console.log(`[dev] ${name} exited (code ${code})`);
    if (critical) stopAll(code ?? 1);
  });
}

process.on("SIGINT", () => stopAll(0));
process.on("SIGTERM", () => stopAll(0));

// 1. Backend. A local backend that already answers is reused (starting a
//    second one fails with "a local backend is still running").
const url = convexUrl();
const local = /\/\/(127\.0\.0\.1|localhost)[:/]/.test(url);
if (local && (await isUp(url))) {
  console.log(`[dev] Convex backend already running at ${url} — reusing it`);
} else {
  run("convex", "npx convex dev");
}

// 2. Web app.
run("web", "npx vite");

// 3. Site worker, once the backend answers (else it only logs poll errors).
while (!stopping && !(await isUp(convexUrl()))) {
  await new Promise((r) => setTimeout(r, 1000));
}
if (!stopping) {
  run("worker", "node scripts/site-worker.mjs", { critical: false });
}
