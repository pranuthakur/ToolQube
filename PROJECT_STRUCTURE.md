# Project Structure

```
ToolQube/
├── package.json / next.config.ts / tsconfig.json / postcss.config.mjs
├── backup-v1/                  # legacy vanilla site (index.html, styles.css, app.js)
├── public/                     # static assets (empty — fonts/icons via CDN/packages)
└── src/
    ├── app/
    │   ├── layout.tsx          # fonts, ThemeProvider, Navbar/Footer/Toaster
    │   ├── page.tsx            # homepage
    │   ├── globals.css         # Tailwind 4 theme tokens + design system
    │   ├── sitemap.ts / robots.ts
    │   ├── about/page.tsx
    │   ├── features/page.tsx
    │   └── tools/
    │       ├── page.tsx        # all-tools dashboard (search, filters, recent)
    │       └── [slug]/page.tsx # tool page shell + metadata (SSG)
    ├── components/
    │   ├── layout/             # navbar, footer
    │   ├── tools/              # tool implementations + shared shell
    │   │   ├── shared.tsx      # useProcessor, PdfFileList, labels
    │   │   ├── pdf-organize.tsx# merge, split, rotate, extract, organize
    │   │   ├── pdf-edit.tsx    # compress, pdf→jpg, watermark, page numbers, add images
    │   │   ├── image-tools.tsx # jpg→pdf, image→pdf
    │   │   ├── tool-runner.tsx # slug → component map
    │   │   └── recent-tracker.tsx
    │   ├── ui bits              # upload-zone, processing-progress, result-card,
    │   │                       # tool-card, theme-toggle, toaster, reveal
    │   └── theme-provider.tsx
    ├── hooks/
    │   └── use-pdf-thumbs.ts   # PDF.js → JPEG thumbnails for grids
    └── lib/
        ├── tools.ts            # tool registry (categories, status, keywords)
        ├── pdf.ts              # pdf-lib/pdf.js wrappers, worker setup
        ├── toast.ts            # tiny toast pub/sub
        └── utils.ts            # cn, fmtSize, downloadBlob, accept maps
```

## Data flow

1. `lib/tools.ts` is the single registry — nav, dashboard, footer, sitemap and
   tool routes all derive from it.
2. `tools/[slug]/page.tsx` (server) resolves metadata + renders `ToolRunner`.
3. `ToolRunner` lazy-maps slug → client component; heavy PDF libs are imported
   only inside tool modules.
4. Shared hooks: `useProcessor` (progress/result/busy state machine),
   `usePdfThumbs` (PDF.js page previews), `UploadZone` (react-dropzone).

## Theming

CSS variables in `globals.css` (`:root` light, `.dark` dark) mapped into
Tailwind 4 `@theme inline` tokens; `next-themes` toggles `.dark` on `<html>`
with `disableTransitionOnChange` to avoid flash.
