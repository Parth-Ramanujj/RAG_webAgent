// Runs the pure self-checks of convex/lib modules in node.
// Usage: node scripts/selfcheck.mjs studioDesign:checkStudioDesign studioValidate:checkStudioValidate
import { build } from "esbuild";
import { pathToFileURL } from "node:url";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const dir = mkdtempSync(join(tmpdir(), "zcheck-"));
let failed = 0;
for (const arg of process.argv.slice(2)) {
  const [mod, fn] = arg.split(":");
  const out = join(dir, `${mod}.mjs`);
  const r = await build({
    entryPoints: [`convex/lib/${mod}.ts`], bundle: true, format: "esm", platform: "node", write: false,
  });
  writeFileSync(out, r.outputFiles[0].text);
  try {
    (await import(pathToFileURL(out).href))[fn]();
  } catch (e) {
    failed++;
    console.error(e.message);
  }
}
process.exit(failed ? 1 : 0);
