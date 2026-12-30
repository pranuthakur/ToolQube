# ToolQube — agent notes

## Build & serve
- `npm run build` → production build (`output: "standalone"`).
- **Do NOT run `next build` while a standalone server is running from `.next/standalone`** — the running server locks files under `.next/` and the build stalls silently (watch CPU; kill the server first).
- Standalone server: `node .next/standalone/server.js` (env `PORT`, `HOSTNAME`). `next start` is broken with standalone output.
- After each build, standalone needs manual assets (same as `electron/main.cjs` does):
  - `cp -r .next/static .next/standalone/.next/static`
  - `cp -r public .next/standalone/public`
  - **Restart the server after copying** — it scans static/public dirs once at startup; files added later 404.
- QA: `npx playwright test` uses `baseURL http://localhost:3000` (playwright.config.ts). `TOOLQUBE_BASE_URL` env overrides it for every spec.
- **Run the full regression against the standalone production build, not `next dev`** — dev mode fails env-sensitive specs (HMR websocket assertions, hydration races on `setInputFiles`, on-demand compile stalls → timeouts). Recipe: build → copy static+public → `PORT=3100 node .next/standalone/server.js` → `TOOLQUBE_BASE_URL=http://localhost:3100 npx playwright test` (all green at Mission 500: 1180/1180).

## Conventions
- Tools: add entry to `TOOLS` in `src/lib/tools.ts`, component to `src/components/tools/`, register slug in `tool-runner.tsx` `COMPONENTS`, icon key in `tool-card.tsx` `ICONS`.
- Tool UI: reuse `Shell` (exported from `src/components/tools/shell.tsx` — keep it free of heavy lib imports), `useProcessor`/`SectionLabel`/`PdfFile` from `shared.tsx`, `UploadZone`, `ResultCard`.
- PDF libs are split: `@/lib/pdf-doc` (pdf-lib), `@/lib/pdf-view` (pdfjs-dist + local worker `/pdf.worker.min.mjs`), `@/lib/pdf` (barrel). Heavy deps (jszip, xlsx, papaparse, smol-toml, tesseract.js, pdf-lib, pdfjs-dist) are lazy-loaded via `src/lib/lazy-deps.ts` or `await import()` inside async process functions — never statically import them in tool modules or shared components.
- Saved Files: IndexedDB via `src/lib/local-files.ts`; `UploadZone` auto-saves PDFs and consumes staged files gated by `accept`.

## Rebrand notes (PDFNOVA/ToolNova → ToolQube)
- Product name ToolQube, npm `toolqube`, Electron `productName` ToolQube, installer `ToolQube-Setup-${version}.exe`.
- **Preserved for compatibility — do NOT rename:** IndexedDB `pdfnova-local` + `pdfnova-pending-file` (`src/lib/local-files.ts`), Electron `appId` `com.pdfnova.desktop`, legacy `backup-v1/` + root `index.html`/`app.js`/`styles.css`.
- SEO domain is centralized in `src/lib/site.ts` (`SITE_URL`, override via `NEXT_PUBLIC_SITE_URL`; default `https://tool-qube.vercel.app`). All metadataBase/canonical/OG/sitemap/robots URLs derive from it — do not hardcode domains elsewhere.
- Icons: TQ monogram; regenerate PNGs with `node scripts/generate-icons.mjs` (mirrors `src/components/logo.tsx` / `src/app/icon.svg`).

## Environment quirks (this machine)
- Device Guard blocks all Electron executables — cannot launch `electron .` or packaged app; `spawn UNKNOWN`/exit 199.
- electron-builder NSIS step throws `spawn UNKNOWN` at uninstaller signing — non-fatal, installer still produced.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
