You are joining an existing project called **Zyntral-AI**. Read this whole brief before changing anything.

## What the product is

Zyntral-AI is a SaaS-style "prompt + documents → hosted website with an AI chatbot" builder.

1. A user enters a site name, a prompt, and 1–5 sources (pasted text, .txt/.md/.pdf upload, or a website URL).
2. The backend turns the sources into a RAG knowledge base (chunks + 768-dim Gemini embeddings in a Convex vector index).
3. AI generates the website.
4. The user gets a public link `/site/<slug>`. Every generated site has a floating chatbot that answers only from the user's own data, with sources.

The rest of the app (Home, Marketplace, Platform, Roadmap, Waitlist, Admin portal, Workspace) is marketing/demo UI around this. The site builder lives in the Workspace "Site Builder" tab.

## Stack

- Frontend: Vite + React 19 + TypeScript + React Router (`src/`). Electron wrapper in `electron/` (uses HashRouter, so links become `#/site/<slug>`).
- Backend: Convex (`convex/`). Local dev deployment on `http://127.0.0.1:3210`.
- AI: Google Gemini REST via plain `fetch` (`convex/gemini.ts`), Groq as fallback (`convex/groq.ts`), NVIDIA reranker (`convex/nvidia.ts`).
- **Before touching any Convex code, read `convex/_generated/ai/guidelines.md`.** It overrides general Convex knowledge (use indexes not `.filter`, validators on every function, `internal*` for non-public functions, bounded reads).

## Run it

```
npm install
npm run dev
```

`npm run dev` (`scripts/dev-all.mjs`) starts Convex (`npx convex dev`, skipped if a local backend already answers), Vite on port 5173, and the local site worker. Ctrl+C stops all of them. First-time setup is in `SETUP.md`.

API keys live only in the Convex environment, never in source or `VITE_*` vars:

```
npx convex env set GEMINI_API_KEY <key>
npx convex env set GROQ_API_KEY <key>      # optional fallback
npx convex env set NVIDIA_API_KEY <key>    # optional reranker
```

Never print, commit or zip `.env.local` or any key. `backup-*.zip` contains `.env.local` — do not share or commit it.

## The five build modes (user picks one in `src/components/SiteBuilder.tsx`)

| Mode value | UI label | How it works |
|---|---|---|
| `studio` (default, first) | Studio build — AI designs from your prompt (3D + motion) | "AI decides, tested kits execute." `convex/studioBuild.ts`: `plan` (Site Spec, merged with the industry checklist in `convex/lib/studioDefaults.ts`) → 60 s plan review (`src/components/StudioPlanPanel.tsx`, `approvePlan`, auto-continue) → `design` (tokens → `styles.css` via `convex/lib/studioDesign.ts`, contrast fix, CSS sanitizer) → `pages` (batches of 3, JSON `{html,css,js}`, validator `convex/lib/studioValidate.ts` + one repair call). Pages only pick effects/components through `data-fx` / `data-ui`; the hand-written kits in `studio-kit/` (built to `public/studio-kit/` by `npm run build:kit`; catalogue in `convex/lib/studioKit.ts`, `node scripts/check-kit.mjs` keeps them in sync) do the 3D (three.js), motion (GSAP, Lenis), cart, checkout, forms, tabs, etc. |
| `html` | Full website — multi-page (Pro) | AI writes structured JSON only (plan → sections per page). A hand-written deterministic design system in `convex/lib/siteRender.ts` renders one HTML doc with a JS router for 3–5 pages. ~6 AI calls, ~20 s. |
| `custom` | Custom build — AI codes your prompt | AI acts like a coding agent: plans up to 100 pages, writes shared `styles.css` / header / footer / `script.js`, then codes each page as its own HTML file in batches of 3. Pipeline in `convex/customBuild.ts`, pure helpers in `convex/lib/customSite.ts`. One AI call per page. |
| `template` | Quick one-page site | AI fills a fixed JSON schema; a React template renders it. |
| `local` | Local generator (advanced) | A job is queued; `scripts/site-worker.mjs` on the user's machine runs a command from `SITE_GENERATOR_CMD` and uploads the HTML. See `WORKER.md`. |

## Key files

- `convex/schema.ts` — tables: `sites` (slug, ownerKey, mode, status `processing|ready|failed`, stage text, content, html, pagesTotal/pagesDone), `site_chunks` (vector index `by_embedding`, filter `siteId`), `site_chat_hits` (chat rate limit), `site_files` (custom-mode files: path, kind `page|shared`, status `pending|done`, attempts, content).
- `convex/sites.ts` — public `create`, `getBySlug` (never returns ownerKey), `listMine`, `remove` (batched deletes via scheduler), `generateUploadUrl`, plus internal `setStage` / `finish` / `fail` / chunk helpers.
- `convex/siteBuilder.ts` — `build` internalAction: sources → text → `chunkText` (`convex/lib/chunk.ts`) → embed → save chunks → generate site by mode. Also public `chat` action: embed question → `ctx.vectorSearch` filtered by site → rerank → answer only from context.
- `convex/customBuild.ts` — `start` (plan + shared files), `pages` (codes the next 3 pending pages, reschedules itself to stay under Convex's 10-minute action limit), `getPage` public query `{slug, path}` that returns one composed HTML page.
- `src/pages/GeneratedSite.tsx` — `/site/:slug`. html/local modes: sandboxed `srcdoc` iframe. custom mode: `CustomSite` component loads one page at a time via `getPage` and listens for `postMessage` navigation.
- Studio fallbacks: page ladder recorded in `site_files.fallbackLevel` (1 AI page, 2 repaired, 3 simple sections, 4 Pro renderer, 5 simple page; levels 4–5 still get live cart/checkout/form components); Gemini → Groq; global `ai_rate` limiter (`GEMINI_RPM`, default 10) and a per-site call/time budget; `watchdog` kicks a stuck build at 6 min and finishes it at 12 min. "Retry these pages" = `retryFallbackPages`. Optional visual QA: `SITE_VISUAL_QA=1` in the worker (needs the `playwright` package, otherwise skipped) → `claimQaJob` / `reportQa`, failing pages rebuilt once with the QA notes.
- `src/components/SiteChatWidget.tsx` — the one chatbot UI, used by every mode. Renders answers as text, never HTML.
- `scripts/dev-all.mjs`, `scripts/site-worker.mjs` — dev orchestration and the local worker.

## Rules and gotchas you must keep

- **Iframe security:** generated sites run in `sandbox` iframes **without `allow-same-origin`**, so generated code cannot reach Zyntral's origin or the admin session token. Never add `allow-same-origin`.
- Inside the sandbox `localStorage` throws, so `composePage` injects an in-memory storage shim. Generated-app data resets on reload — known limit.
- **Kit files are inlined by the host** (`loadKit`/`inlineKit` in `GeneratedSite.tsx`): Chrome blocks a null-origin sandbox from loading localhost files. Studio page JS may not use fetch/storage/eval/alert/location or handle forms — the validator rejects it (an AI checkout script once navigated the frame away).
- Iframe ↔ host bridge messages: `zyntral:nav` (custom-mode page change), `zyntral:state` (studio cart/theme/lang kept across pages, re-injected as `window.__ZSTATE`), `zyntral:error` (logged only) and `zyntral:open-chat` (any element with `data-chat` opens the chatbot with a prefilled question). The host only accepts messages from its own iframe's `contentWindow`.
- Gemini structured output **drops fields not listed in `required`** — keep every schema field required.
- The user's free Gemini key: only `gemini-2.5-flash` is fast and reliable. Rate limits are tight; custom builds retry a failed page up to 4 times (20 s delay), then ship a simple fallback page.
- Groq `max_tokens` is clamped to 8000 (Groq counts it against tokens-per-minute).
- Convex documents max out at 1 MiB — HTML is capped at 900,000 chars.
- Generated sites use no photos (CSS / SVG / emoji only). Model text in the Pro renderer is always HTML-escaped.
- Owner identity is an anonymous UUID in `localStorage` key `zyntral_site_owner_key` — no accounts yet.

## Checks before you say you're done

```
npx tsc -b
npx tsc -p convex --noEmit
npm run lint
node scripts/selfcheck.mjs siteRender:checkSiteRender customSite:checkCustomSite
node scripts/selfcheck.mjs studioDesign:checkStudioDesign studioValidate:checkStudioValidate studioDefaults:checkStudioDefaults
node scripts/check-kit.mjs
# kit test page: /studio-kit/test.html (also ?nowebgl, ?reduced, ?nokit) → all passed
```

Known: lint has older errors in files outside the site builder (AdminPortal, gemini.ts, contacts.ts, etc.); don't add new ones. For UI changes, run `npm run dev`, build a real site from the Workspace → Site Builder tab, open `/site/<slug>`, and ask the chatbot a question whose answer appears only in your source text.

## Current state

- All of the above works and was tested end to end (Pro sites in ~20 s; custom builds of 1, 12 and 31 pages; delete during a build leaves no rows).
- Studio tested end to end: Gujarati restaurant, SaaS (pricing toggle, blog filter, stepper), cinematic portfolio, e-commerce (filter/sort/search, cart across pages, demo checkout); Groq-only build; no-AI build (all level-5 pages, still working cart/checkout); delete mid-build.
- Not yet tested: a full 100-page build, Playwright visual QA with the package installed.
- Studio work is on branch `studio-build` — check `git status` before you start and don't overwrite it.
- Not built yet: user accounts, editing a generated site, ZIP download / custom domains, streaming chat answers, multi-page URL crawling.

## How to work with the owner

The owner writes in Gujlish (Gujarati in Latin script) and wants you to decide and build on your own, verify it really works, then report plainly in simple Gujlish: what changed, what you tested, what you did not test. Keep changes small and follow the existing code style.

## Your task

<WRITE YOUR TASK HERE>
