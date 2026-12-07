# Features

## Working tools (12)

| Tool | Route | What it does |
|---|---|---|
| Merge PDF | `/tools/merge-pdf` | Combine multiple PDFs in any order (reorder with arrows) |
| Split PDF | `/tools/split-pdf` | Extract a page range, selected pages, or every page as a ZIP |
| Organize PDF | `/tools/organize-pdf` | Drag-reorder pages, rotate, delete/restore — visual thumbnails |
| Extract PDF Pages | `/tools/extract-pages` | Click pages to select, export a new PDF |
| Rotate PDF | `/tools/rotate-pdf` | Rotate all pages or pick pages; ±90° / 180° |
| Compress PDF | `/tools/compress-pdf` | Object-stream optimization with honest before/after sizes |
| PDF to JPG | `/tools/pdf-to-jpg` | Render pages to JPG at 3 resolutions; preview + ZIP download |
| JPG to PDF | `/tools/jpg-to-pdf` | JPG/PNG → PDF, reorderable, margin control |
| Image to PDF | `/tools/image-to-pdf` | JPG/JPEG/PNG/WEBP; drag-reorder, per-image rotate; A4/A3/Letter/Legal/Fit; portrait/landscape/auto; fit/fill/original scaling; margins; quality tiers; per-page or packed layout |
| Add Watermark | `/tools/watermark-pdf` | Custom text, 9 positions, opacity, rotation, size |
| Page Numbers | `/tools/page-numbers` | 6 positions, 5 number formats (decimal/roman/alpha), custom start |
| Add Images to PDF | `/tools/add-images` | Stamp JPG/PNG onto every page, 9 positions, size slider |

## Announced (Coming soon — intentionally not functional yet)

- **Protect PDF** — will use genuine PDF encryption when a compatible
  client-side library is integrated.
- **Unlock PDF** — will only work with the correct password; no bypasses.

## Platform

- Light/dark theme with system detection and persistence (`next-themes`)
- Tool dashboard with live search, category filters, recently-used tracking
- Drag & drop uploads (react-dropzone), file validation, previews, progress bars
- All processing local via pdf-lib, PDF.js, JSZip — zero uploads
- SEO: per-tool metadata, OG tags, sitemap, robots.txt
- Responsive down to mobile; `prefers-reduced-motion` respected
