# ToolQube expansion roadmap — 200 to 250 live tools

## Verified starting point

- PDF 58, Image 89, Text 21, Converter 14, Document 18 = **200 live tools**, plus 2 coming-soon entries excluded.
- Previous verification: 754/754 Playwright passed, TypeScript/build/registry passed, 213 generated routes. Preserve all working-tree changes and the existing security fixes.
- Counts are based on live entries in `TOOLS` (`src/lib/tools.ts`), not raw section labels.
- Keep Next.js/React/TypeScript, lazy-loaded components, existing shared UI, PDF libraries, JSZip, XLSX and secure Office helpers. No framework upgrades.

## Duplicate audit and same-category replacements

All candidates were compared against existing tool titles, slugs, components and behavior. These eleven candidates substantially duplicate live tools and are replaced within their own category:

| Candidate replaced | Existing overlap | Replacement | Why it is distinct |
|---|---|---|---|
| PDF Bates Numbering | `pdf-bates-numbering` already provides sequential Bates IDs | PDF Page Text Density Analyzer (`pdf-page-text-density`) | Per-page text availability/density is a separate document diagnostic. |
| PDF Grayscale Converter | `pdf-grayscale` already converts pages to grayscale | PDF JavaScript Action Inspector (`pdf-javascript-action-inspector`) | Reports potentially active PDF action dictionaries without executing them. |
| PDF Page Background Color | `pdf-page-background` already applies page backgrounds | PDF Image Resolution Auditor (`pdf-image-resolution-auditor`) | Reports embedded image dimensions and estimated effective DPI. |
| Image Histogram Analyzer | `image-histogram` already shows RGB/luminance histograms | Image Channel Clipping Analyzer (`image-channel-clipping-analyzer`) | Quantifies clipped black/white pixels per channel. |
| Image Channel Mixer | `image-channel-mixer` already mixes RGB channels | Image Print Size Calculator (`image-print-size-calculator`) | Calculates physical print dimensions without changing metadata. |
| Image Vignette Editor | `image-vignette` already edits vignette radius/strength | Image Gradient Map Editor (`image-gradient-map`) | Maps luminance to multiple editable color stops; distinct from two-color duotone. |
| Image Threshold Editor | `image-threshold` already performs global luminance thresholding | Image Exposure Bracketing Generator (`image-exposure-bracketing`) | Generates a bounded set of exposure variants from one image. |
| XML to JSON Converter | `xml-to-json` already safely converts XML | JSON Lines to JSON Array Converter (`jsonl-to-json-array`) | Converts one JSON value per line into a validated array. |
| YAML to JSON Converter | `yaml-to-json` already safely converts YAML | JSON Array to JSON Lines Converter (`json-array-to-jsonl`) | Converts validated JSON arrays to line-delimited JSON. |
| DOCX Document Statistics | `docx-inspector` already reports document structure/counts | DOCX Section Break Inspector (`docx-section-break-inspector`) | Reports section page setup, columns and header/footer references. |
| XLSX Workbook Statistics | `xlsx-inspector` already reports dimensions, formula counts and cell types | XLSX Named Range Inspector (`xlsx-named-range-inspector`) | Lists workbook/sheet-scoped names and references. |

The remaining candidates have distinct inputs, outputs or transformations. PDF thumbnail export creates individual image files; the contact sheet lays labeled thumbnails into a configurable page grid. The existing image metadata viewer states an aspect ratio; the new analyzer additionally compares common target formats and computes compatible dimensions. The text template tool fills values; the placeholder extractor inventories unique tokens and counts.

## Authoritative 50-tool list and batches

### Batch 1 — PDF tools 1–10 (target total 210)

1. PDF Page Number Extractor — `pdf-page-number-extractor`
2. PDF Table of Contents Generator — `pdf-toc-generator`
3. PDF Contact Sheet Generator — `pdf-contact-sheet`
4. PDF Page Text Density Analyzer — `pdf-page-text-density` (replacement for duplicate Bates numbering)
5. PDF Page Color Classifier — `pdf-page-color-classifier`
6. PDF JavaScript Action Inspector — `pdf-javascript-action-inspector` (replacement for duplicate grayscale converter)
7. PDF Page Dimension Normalizer — `pdf-dimension-normalizer`
8. PDF Content Bounds Detector — `pdf-content-bounds`
9. PDF Image Resolution Auditor — `pdf-image-resolution-auditor` (replacement for duplicate page background)
10. PDF Metadata Comparator — `pdf-metadata-comparator`

### Batch 2 — PDF tools 11–12 + Image tools 13–20 (target total 220)

11. PDF Text Search and Locator — `pdf-text-search-locator`
12. PDF Page Inventory — `pdf-page-inventory`
13. Image Channel Clipping Analyzer — `image-channel-clipping-analyzer` (replacement for duplicate histogram analyzer)
14. Image Print Size Calculator — `image-print-size-calculator` (replacement for duplicate channel mixer)
15. Image False Color Generator — `image-false-color`
16. Image Gradient Map Editor — `image-gradient-map` (replacement for duplicate vignette editor)
17. Image Exposure Bracketing Generator — `image-exposure-bracketing` (replacement for duplicate threshold editor)
18. Image Morphology Editor — `image-morphology`
19. Image Chroma Key — `image-chroma-key`
20. Image Aspect Ratio Analyzer — `image-aspect-ratio-analyzer`

### Batch 3 — Image tools 21–22 + Text tools 23–30 (target total 230)

21. Image Watermark Tiler — `image-watermark-tiler`
22. Image Texture Analyzer — `image-texture-analyzer`
23. Text Column Formatter — `text-column-formatter`
24. Text Outline Generator — `text-outline-generator`
25. Text Sentence Splitter — `text-sentence-splitter`
26. Text Keyword Density Analyzer — `text-keyword-density`
27. Text Placeholder Extractor — `text-placeholder-extractor`
28. Text Markdown Table Formatter — `text-markdown-table-formatter`
29. Text List Comparator — `text-list-comparator`
30. Text Find and Replace Batch — `text-find-replace-batch`

### Batch 4 — Converter tools 31–36 + Document tools 37–40 (target total 240)

31. JSON Lines to JSON Array Converter — `jsonl-to-json-array` (replacement for duplicate XML-to-JSON)
32. JSON to YAML Converter — `json-to-yaml`
33. JSON Array to JSON Lines Converter — `json-array-to-jsonl` (replacement for duplicate YAML-to-JSON)
34. CSV to XML Converter — `csv-to-xml`
35. XML to CSV Converter — `xml-to-csv`
36. HTML Entities Encoder and Decoder — `html-entities`
37. DOCX Text Replacer — `docx-text-replacer`
38. DOCX Comment Extractor — `docx-comment-extractor`
39. DOCX Comment Remover — `docx-comment-remover`
40. DOCX Tracked Changes Inspector — `docx-tracked-changes-inspector`

### Batch 5 — Document tools 41–50 (target total 250)

41. DOCX Heading Extractor — `docx-heading-extractor`
42. DOCX Section Break Inspector — `docx-section-break-inspector` (replacement for duplicate DOCX statistics)
43. DOCX Style Inspector — `docx-style-inspector`
44. XLSX Sheet Renamer — `xlsx-sheet-renamer`
45. XLSX Empty Row and Column Cleaner — `xlsx-empty-row-column-cleaner`
46. XLSX Column Extractor — `xlsx-column-extractor`
47. XLSX Named Range Inspector — `xlsx-named-range-inspector` (replacement for duplicate XLSX statistics)
48. XLSX Formula Inspector — `xlsx-formula-inspector`
49. PPTX Text Extractor — `pptx-text-extractor`
50. PPTX Presentation Inspector — `pptx-presentation-inspector`

## Verification ledger

| Batch | Category counts after batch | Cumulative total | Functional tests | TypeScript | Registry | Limitations |
|---|---|---:|---|---|---|---|
| 1 | PDF 68; Image 89; Text 21; Converter 14; Document 18 | 210 | 11/11 passed against fresh production build | Passed | 210 live entries and 210 component mappings verified | Printed page-number detection is heuristic; bounds and image DPI are approximate; action inspection is static and may miss unsupported structures. |
| 2 | PDF 70; Image 97; Text 21; Converter 14; Document 18 | 220 | 11/11 passed against fresh production build | Passed | 220 live entries and 220 component mappings verified | Text search covers selectable text spans; coordinates are approximate; image clipping and target-ratio comparisons use explicit pixel/ratio methods. |
| 3 | PDF 70; Image 99; Text 29; Converter 14; Document 18 | 230 | 13/13 passed against fresh production build | Passed | 230 live entries and 230 component mappings verified | Watermark tiling is bounded to 20 MP and 10,000 tiles; texture metrics use a 512-pixel-side sample and treat transparent samples as black; regex replacements use a disposable 2.5-second worker and bounded output. |
| 4 | PDF 70; Image 99; Text 29; Converter 20; Document 22 | 240 | 12/12 passed against fresh production build, including extended named entities | Passed | Final registry pass verifies the batch's 10 slugs and component mappings among 250 live tools | XML flattening includes record attributes; DTD-bearing XML is rejected. DOCX parsing/removal uses preflight ZIP limits and safe XML. The earlier readiness failure was specific to the development server; production route passed. |
| 5 | PDF 70; Image 99; Text 29; Converter 20; Document 32 | 250 | 14/14 passed against fresh production build | Passed | 250 live entries and 250 component mappings verified; no slug or icon gaps | Worksheet formulas are never evaluated; rename rejects unrewritable structures. Cleaner compacts inner blanks only without formulas/names; otherwise it trims trailing blanks. PPTX inventory is package-level and does not OCR slide images. PPTX text exports JSON, Markdown and plain text. |
| Final | 70 / 99 / 29 / 20 / 32 | **250** | Targeted production security/resource/new-tool set: 95/95 passed. Complete production suite: **815 passed, 0 failed, 0 skipped, 0 flaky** in 35.8 minutes, one worker across eight sequential Edge lifecycle groups. | Passed | 250 live entries, 250 component mappings, no slug/title/description duplicates or icon gaps; 254 sitemap URLs include all 250 live tool routes | One initial ungrouped run had a single Edge `ERR_NETWORK_IO_SUSPENDED` at 814/815. Trace showed a failed main-document request followed by HTTP 200 on the same route. The grouped full run passed without retries or assertion changes. |

## Shared implementation/security requirements

- Keep processing local, lazy loaded, and compatible with Electron/Vercel. Do not pull heavy processors into the homepage shell.
- Reuse app/tool/upload readiness checks; install download listeners before clicks. Assert real transformed bytes/content.
- Office parsers must call `loadSafeOfficeZip` before inflation and use safe XML parsing. Do not execute macros, scripts, links, or embedded content.
- User regexes must reuse the bounded worker. Keep explicit input, pixel, page, output, and decompression limits. Release object URLs, canvases and workers on reset/unmount.
- `js-yaml` exists transitively in the lockfile but is not a direct dependency; do not import transitive packages. JSON-to-YAML can use a safe JSON-model serializer. Add a dependency only if implementation evidence justifies it.

## Persistent implementation checkpoint — 2026-12-14

- Batch 1 is implemented and registered. The PDF dimension normalizer originally failed on a valid blank page because `pdf-lib` rejects page embedding when `/Contents` is absent. It now inserts an empty content stream before embedding, preserving blank pages. The metadata-comparator test now waits for the remaining upload zone after the first file has been accepted. Both cases pass targeted reruns.
- Batch 2 is implemented and registered. It adds a bounded local morphology worker at `public/morphology-worker.js`; the worker applies square binary morphology, transfers pixel buffers, and is terminated on completion, failure, timeout or component unmount. Output image canvases are cleared after encoding, single-image object URLs use the shared revoking hook, and transformed previews are capped.
- The first Batch 2 combined run had one cold-run readiness failure: server-rendered page content was present, but `data-app-ready="true"` had not appeared within the existing readiness bound. The other ten cases passed, and the affected case passed on a focused rerun. This is recorded as a runner/server-startup flake pending the full production-build suite; the readiness assertion was not weakened and no delay was added.
- The installed Edge channel is used for local browser checks because Playwright Chromium is not installed. Batch 1 and Batch 2 coverage is in `qa/expansion-250-batch1.spec.ts` and `qa/expansion-250-batch2.spec.ts`.
- Batch 3 adds the image watermark tiler and sampled texture analyzer, four text-format/extraction utilities, a sentence splitter, a keyword analyzer, a list comparator, and ordered find/replace backed by the existing bounded regex worker. Tests cover downloaded outputs, image pixel changes, invalid and pathological regex patterns, cancellation, worker termination and phone-width routes. One first-run Markdown assertion expected more delimiter dashes than needed; corrected to assert valid centered syntax and escaped pipes, then passed.
- Batch 4 adds six converters and four DOCX comment/revision tools. The initial XML-to-CSV test uncovered that record-level XML attributes were omitted; the flattener now emits them as `@attribute` fields. DOCX comment removal was confirmed to keep split-run body text while deleting associated package parts and markers. Production testing passed all 12 cases, including `&eacute;` decoding. The earlier dev `Unexpected end of JSON input` occurred before app readiness and did not reproduce against production.
- Batch 5 adds document heading/section/style inspection, five workbook tools, and two presentation tools. The first run exposed a default SheetJS “no fill” style that caused blank cells to appear meaningful; the cleaner now ignores that default style while preserving custom styles. It also found a selector ambiguity and mismatched checkbox accessible name, both corrected. Production testing passed all 14 cases, including JSON and Markdown slide exports.
- Fresh production build completed successfully with 263 routes and 104 KB shared first-load JavaScript. Homepage, tools directory, sitemap, all required local worker assets and representative routes across all five categories returned HTTP 200. The 95-test production targeted set passed in 4.1 minutes: all 50 new tools, legacy DOCX/Office ZIP security tests, catastrophic-regex worker safety, and image/PDF resource-lifecycle checks.
- The first complete production suite completed with 814 passed and one failed in 43.9 minutes. The failed `Text Reverser` navigation was an Edge transport error (`ERR_NETWORK_IO_SUSPENDED`), not an assertion or server/application failure. Trace shows its initial document request at status `-1`; the route then returned HTTP 200 with assets, and later Text Reverser tests passed. A fresh 7-case rerun passed. The full suite was then rerun with one worker and Edge restarted between eight sequential file groups; all 815 passed with no retries or assertion changes.
- Final integrity: 250 live entries and 2 coming-soon entries excluded; counts PDF 70, Image 99, Text 29, Converter 20, Document 32. There are 250 component mappings, unique slugs/titles/descriptions, no missing icons, and all 250 live tool slugs appear in the 254-URL sitemap. Canonical route and phone-width tests passed for every new batch.
- Final verification: `npx.cmd tsc --noEmit` passed; `npm.cmd run build` passed; full Playwright JSON reports 815 expected, 0 skipped, 0 unexpected, 0 flaky. The 95-test focused production set includes regex, DOCX/Office archive, worker/object URL, and repeated processing checks. Object URLs were created/revoked 8/8 (0 active); PDF workers created/terminated 1/1 (0 active). Heap rose transiently after file-processing batches but the sampled series was non-monotonic; no sustained leak was confirmed. The full browser run stayed on the monitored standalone server.
- Local preview on `http://127.0.0.1:3001` remained responsive after the full suite: homepage, directory, sitemap, PDF/regex/morphology workers, and representative routes returned HTTP 200. Port 3000 remained occupied by the unrelated CardioAI service and was not touched.
- Dependency audit remains unverified from the earlier security checkpoint: the registry is `https://registry.npmjs.org/`, TLS verification stayed enabled, and project-local npm cache diagnostics succeeded, but the bulk advisory endpoint remained inaccessible. The previous 12 moderate and 4 high advisories therefore remain unidentified; this 250-tool expansion added no dependencies and no audit clearance is claimed.
- Current final checkpoint: PDF 70, Image 99, Text 29, Converter 20, Document 32 = **250 live tools**, 2 coming soon. This is **41.12%** of the 608-tool long-term target (250/374, or 66.84%, of the first-five-category target). Full-suite evidence: `audit-logs/playwright-250-final.json` and `audit-logs/playwright-250-final-console.log`; the earlier single-lifecycle run is retained as `playwright-250-full-run1.json`/`-console.log`; targeted 95-case evidence is `playwright-250-targeted.json`/`-console.log`. No commit, push or deployment was performed.

## Final targets

PDF 70, Image 99, Text 29, Converter 20, Document 32 = **250 live tools**; coming-soon remains 2 and excluded. This is 250/608 = **41.12%** of the long-term target.
