# Universal Result Preview implementation

ToolQube’s existing result cards open previews from the generated file’s Blob and filename. The preview dialog reuses the same Blob for downloads. It loads the matching renderer on demand and releases its resources when closed or removed. Tools that already show the complete result inline can suppress the additional preview action.

The [coverage report](result-preview-coverage.md) lists all 374 live tools. Shared previews cover 309 tools (82.6%). Another 52 have complete existing result displays, bringing result inspection coverage to 361 tools (96.5%).

## Formats and limits

| Format | Preview |
| --- | --- |
| PDF | Canvas rendering through the bundled PDF.js worker. Page navigation, zoom, width and page fitting, and groups of five thumbnails. A single page and one thumbnail can render concurrently. Password-protected or damaged PDFs show a download fallback. |
| Raster image | PNG, APNG, JPEG, WebP, GIF, BMP, ICO and still AVIF, subject to browser decoding. Displays dimensions, file size and transparency. Tools that supply the original support a slider and side-by-side comparison. Images are bounded to 20 megapixels and 16,384 pixels on either side. |
| Text and source | UTF-8 text, JSON, XML, HTML, SVG source, Markdown and supported code extensions. Provides wrapping, copy, source highlighting, line numbers and formatted JSON. The text display reads up to 256 KiB and shows up to 100,000 characters and 800 lines. Clipboard copying is available up to 2 MiB. |
| Delimited data | CSV and TSV exported data, including structured tool reports. The table view shows up to 80 rows and 24 columns, with a source view available. |
| DOCX | Extracted content with headings, lists, basic run formatting and tables. Page layout may differ from Microsoft Word. |
| XLSX | Sheet selection, row and column headers, and saved cell values. Shows up to 100 rows and 20 columns per sheet. Formula values come from the saved workbook cache. |
| PPTX | Selectable slides with extracted text in presentation order. Artwork and slide layout are omitted. |
| Media | Future results can use native audio or video controls for duration, seeking and volume. Support depends on the browser’s container and codec support. |
| Other files | ZIP, legacy or macro-enabled Office formats, raw TQRGBA1 and other unsupported binaries can be downloaded. |

The shared dialog applies a 25 MiB input limit, and Office previews additionally apply a 32 MiB expanded-package limit. Markup, spreadsheet values and Office text are rendered as text nodes. PDF renders to a canvas. Native media and raster previews use local object URLs.

## Files

- Result descriptors and dispatch use `src/lib/result-preview.ts` and `src/components/result-preview.tsx`.
- Format renderers live in `src/components/result-preview-pdf.tsx`, `result-preview-image.tsx`, `result-preview-text.tsx` and `result-preview-office.tsx` in the same directory.
- Shared result interfaces changed in `src/components/result-card.tsx`, `src/components/tools/pdf-edit.tsx` and `src/components/tools/shared.tsx`.
- Office parsing changed in `src/lib/docx.ts`, `office-document-b5.ts`, `office-secure.ts`, `office-xlsx.ts` and `office-zip.ts` in the same directory.
- Image comparison is connected in `image-batch.tsx`, `image-compress.tsx`, `image-mission350.tsx`, `image-resize.tsx` and `image-transform.tsx` under `src/components/tools/`.
- Tool display integration changed in `converter-expansion-b6.tsx`, `docx-md.tsx`, `final-expansion.tsx`, `image-adjust.tsx`, `image-comparator.tsx`, `image-exif-gif.tsx`, `image-expansion-300-b2.tsx`, `mission374-converters.tsx`, `mission374-text.tsx`, `pdf-expansion-250-b1.tsx`, `pdf-to-text.tsx`, `text-expansion-250-b3-a.tsx`, `text-expansion-250-b3-b.tsx` and `text-expansion-b6.tsx` under `src/components/tools/`.
- Playwright coverage lives in `qa/result-preview.spec.ts`, `qa/result-preview-visual.spec.ts` and `qa/result-preview-office.spec.ts`.

## Verification

The local production server is running at [http://localhost:3100](http://localhost:3100). TypeScript, the registry check for 374 live tools, the Vercel-mode build and the standalone build passed using Next.js 16.5.2 and vendored SheetJS 0.20.3. The standalone server serves the bundled PDF.js worker. Both fresh npm audits reported zero advisories.

Electron packaging configuration is preserved. Device Guard prevents desktop runtime verification on this machine, and the existing NSIS signing failure remains outside the web build.
