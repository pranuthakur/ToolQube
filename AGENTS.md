# ToolQube — agent notes

## Build & serve
- `npm run build` → production build (`output: "standalone"`).
- **Do NOT run `next build` while a standalone server is running from `.next/standalone`** — the running server locks files under `.next/` and the build stalls silently (watch CPU; kill the server first).
- Standalone server: `node .next/standalone/server.js` (env `PORT`, `HOSTNAME`). `next start` is broken with standalone output.
- After each build, standalone needs manual assets (same as `electron/main.cjs` does):
  - `cp -r .next/static .next/standalone/.next/static`
  - `cp -r public .next/standalone/public`
  - **Restart the server after copying** — it scans static/public dirs once at startup; files added later 404.
- QA: `npx playwright test` uses `baseURL http://localhost:3000` (playwright.config.ts). Some specs accept `TOOLQUBE_BASE_URL (formerly PDFNOVA_BASE_URL)` env override; most use relative URLs → run server on :3000.

## Conventions
- Tools: add entry to `TOOLS` in `src/lib/tools.ts`, component to `src/components/tools/`, register slug in `tool-runner.tsx` `COMPONENTS`, icon key in `tool-card.tsx` `ICONS`.
- Tool UI: reuse `Shell` (exported from `pdf-edit.tsx`), `useProcessor`/`SectionLabel`/`PdfFile` from `shared.tsx`, `UploadZone`, `ResultCard`.
- PDF.js worker is local: `/pdf.worker.min.mjs` (see `src/lib/pdf.ts`).
- Saved Files: IndexedDB via `src/lib/local-files.ts`; `UploadZone` auto-saves PDFs and consumes staged files gated by `accept`.

## Rebrand notes (PDFNOVA/ToolNova → ToolQube)
- Product name ToolQube, npm `toolqube`, Electron `productName` ToolQube, installer `ToolQube-Setup-${version}.exe`.
- **Preserved for compatibility — do NOT rename:** IndexedDB `pdfnova-local` + `pdfnova-pending-file` (`src/lib/local-files.ts`), Electron `appId` `com.pdfnova.desktop`, legacy `backup-v1/` + root `index.html`/`app.js`/`styles.css`.
- SEO domain is centralized in `src/lib/site.ts` (`SITE_URL`, override via `NEXT_PUBLIC_SITE_URL`; default `https://tool-qube.vercel.app`). All metadataBase/canonical/OG/sitemap/robots URLs derive from it — do not hardcode domains elsewhere.
- Icons: TQ monogram; regenerate PNGs with `node scripts/generate-icons.mjs` (mirrors `src/components/logo.tsx` / `src/app/icon.svg`).

## Environment quirks (this machine)
- Device Guard blocks all Electron executables — cannot launch `electron .` or packaged app; `spawn UNKNOWN`/exit 199.
- electron-builder NSIS step throws `spawn UNKNOWN` at uninstaller signing — non-fatal, installer still produced.
