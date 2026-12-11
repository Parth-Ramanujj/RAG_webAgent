# Setup (evaluation copy)

This is a confidential evaluation copy. It ships **without**
any backend or API keys — you set up your own, for free, in a few minutes.

## 1. Install dependencies

```bash
npm install
```

## 2. Create your own Convex backend (first time only)

```bash
npx convex dev
```

- When prompted, create a new (anonymous or logged-in) deployment and choose
  **start fresh**.
- This auto-creates your `.env.local` with your own `CONVEX_DEPLOYMENT` and
  `VITE_CONVEX_URL`. Leave this terminal running while you do step 3.

## 3. Add your own AI keys (first time only)

The app uses three providers. Get your own free keys and set them on your
Convex backend (they are stored server-side, never in the code):

| Provider | Get a key at | Used for |
| --- | --- | --- |
| Google Gemini | https://aistudio.google.com/apikey | Embeddings, site generation, PDF text |
| Groq | https://console.groq.com/keys | Text fallback when Gemini is busy |
| NVIDIA (optional) | https://build.nvidia.com | Reranker for better chat answers |

```bash
npx convex env set GEMINI_API_KEY your-gemini-key
npx convex env set GROQ_API_KEY your-groq-key
npx convex env set NVIDIA_API_KEY your-nvidia-key
```

Gemini is required. Groq and NVIDIA are optional — the app degrades gracefully
without them.

Then stop `npx convex dev` with Ctrl+C — from now on step 4 starts it for you.

## 4. Run the project (every time)

One command starts everything — the Convex backend, the web app and the site
worker:

```bash
npm run dev
```

Open http://localhost:5173. Press Ctrl+C to stop all of it.

If a Convex backend is already running, it is reused. To run one service on its
own: `npm run dev:web`, `npm run dev:convex`, `npm run dev:worker`.

## Notes

- The Site Builder lives at **/workspace → Site Builder tab**.
- Generated sites are served at `/site/<slug>`.
- Visiting `/marketplace` seeds demo agent data automatically.
