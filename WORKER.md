# Local site builder worker

When a site is built in **"Build on my machine"** mode, Zyntral does the RAG part
in the cloud (reads your sources, builds the knowledge base) and then parks the
job. A small worker running on **your** computer picks up the job, builds the
full website + chatbot locally (e.g. with the **Antigravity CLI**), and sends the
finished HTML back. The public link `/site/<slug>` then serves it, with the chat
widget wired to the knowledge base.

```
UI (mode: Build on my machine) → Convex builds KB → job parked
                                                       │
            node scripts/site-worker.mjs  ← polls ─────┘
                 │ runs your generator (Antigravity CLI)
                 └─ submits index.html → /site/<slug> goes live
```

## Prerequisites

- `npx convex dev` running (same deployment the app uses).
- Node 18+ on your machine.

## Run it

`npm run dev` already starts the worker with everything else. To run it on its
own (for example with a custom `SITE_GENERATOR_CMD`):

```bash
node scripts/site-worker.mjs
```

With no extra config it uses a **built-in placeholder generator** so you can test
the whole pipeline end-to-end. Create a site in "Build on my machine" mode, and
within a few seconds the worker builds it and the link goes live.

## Wire in Antigravity CLI (or any generator)

> You need the Antigravity CLI (or whatever generator you use) **installed and on
> your PATH**. `'antigravity' is not recognized…` means it isn't — install it, or
> point `SITE_GENERATOR_CMD` at a wrapper script (below).

Set `SITE_GENERATOR_CMD` to the command that builds the site. For each job the
worker gives your command the two paths **two ways** (so you never need shell
variable syntax, which differs between Windows `cmd` and bash):

1. **Environment variables** — `SITE_CONTEXT_FILE` and `SITE_OUT_DIR`.
2. **Appended CLI args** — your command is run as `<your cmd> "<ctxFile>" "<outDir>"`.

The contract is: **read the context file, write `index.html` into the out dir,
exit 0.** The command runs in a fresh temp folder. A non-zero exit (or a missing
`index.html`) marks the site failed, and the tail of the command's output is
shown as the error.

> Do **not** put `$SITE_CONTEXT_FILE` in the command string on Windows — `cmd.exe`
> won't expand it. Read the env var inside a wrapper, or use the appended args.

A wrapper script keeps this simple. Windows (`build-site.cmd`):

```bat
@echo off
antigravity build --brief "%SITE_CONTEXT_FILE%" --out "%SITE_OUT_DIR%"
```

macOS/Linux (`build-site.sh`, `chmod +x` it):

```bash
#!/usr/bin/env bash
antigravity build --brief "$SITE_CONTEXT_FILE" --out "$SITE_OUT_DIR"
```

Then run the worker pointing at the wrapper:

```powershell
# PowerShell
$env:SITE_GENERATOR_CMD = ".\build-site.cmd"; node scripts/site-worker.mjs
```

```bash
# bash
SITE_GENERATOR_CMD=./build-site.sh node scripts/site-worker.mjs
```

Adjust the `antigravity …` line to match your CLI's actual flags.

The generated page is shown in a sandboxed iframe (`sandbox="allow-scripts"`),
so keep everything inline — no external scripts/styles are loaded. The chat
widget is added by the host; don't build your own.

## Environment variables

| Var | Default | Purpose |
|-----|---------|---------|
| `CONVEX_URL` | `VITE_CONVEX_URL` in `.env.local`, else `http://127.0.0.1:3210` | Deployment to poll. |
| `WORKER_SECRET` | *(none)* | If you set `npx convex env set WORKER_SECRET <s>`, pass the same value so only your worker can claim jobs. |
| `SITE_GENERATOR_CMD` | *(none → placeholder)* | Shell command that builds the site (see above). |
