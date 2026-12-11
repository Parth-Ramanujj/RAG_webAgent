// Fails if the kit source and the catalogue in convex/lib/studioKit.ts disagree.
// Run: node scripts/check-kit.mjs
import { readFileSync } from "node:fs";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const fx = read("studio-kit/fx.js");
const ui = read("studio-kit/ui.js");
const cat = read("convex/lib/studioKit.ts");

const list = (name) => {
  const m = cat.match(new RegExp(`export const ${name} = \\[([\\s\\S]*?)\\] as const`));
  return new Set([...m[1].matchAll(/"([^"]+)"/g)].map((x) => x[1]));
};
const fxReg = new Set([...fx.matchAll(/register\("([^"]+)"/g)].map((m) => m[1]));
const scenes = new Set([...fx.slice(fx.indexOf("const SCENES = {"), fx.indexOf("const live")).matchAll(/^ {2}([a-z]+)\(s, o, C\)/gm)].map((m) => m[1]));
const uiReg = new Set([...ui.matchAll(/^UI(?:\.([a-z]+)|\["([a-z-]+)"\]) =/gm)].map((m) => m[1] || m[2]));

let bad = 0;
for (const [label, a, b] of [
  ["fx", fxReg, list("FX_NAMES")],
  ["scenes", scenes, list("SCENES")],
  ["ui", uiReg, list("UI_NAMES")],
]) {
  const onlyKit = [...a].filter((n) => !b.has(n));
  const onlyCat = [...b].filter((n) => !a.has(n));
  if (onlyKit.length || onlyCat.length) {
    bad++;
    console.error(`${label}: only in kit [${onlyKit}] only in catalogue [${onlyCat}]`);
  } else console.log(`${label}: ${a.size} names in sync`);
}
process.exit(bad ? 1 : 0);
