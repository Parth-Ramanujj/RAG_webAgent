// Bundles studio-kit/fx.js and studio-kit/ui.js into single classic scripts
// (IIFE) under public/studio-kit/. Classic scripts served by our own app load
// inside the opaque-origin sandbox without CORS. Run: npm run build:kit
import { build } from "vite";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));

for (const [entry, name, file] of [
  ["studio-kit/fx.js", "ZyntralFx", "zyntral-fx.js"],
  ["studio-kit/ui.js", "ZyntralUi", "zyntral-ui.js"],
]) {
  await build({
    root,
    configFile: false,
    publicDir: false,
    logLevel: "warn",
    build: {
      outDir: "public/studio-kit",
      emptyOutDir: false,
      minify: true,
      sourcemap: false,
      lib: { entry, name, formats: ["iife"], fileName: () => file },
    },
  });
  console.log(`built public/studio-kit/${file}`);
}
