# ToolQube expansion roadmap — 190 live tools now, 608 long-term

## Audit and current baseline

- Audited `src/lib/tools.ts`, `src/components/tools/tool-runner.tsx`, `src/components/tool-card.tsx`, `package.json`, `qa/`, and the shared image/PDF components.
- The registry currently contains **120 live tools and 2 coming-soon tools**, matching the stated overall baseline. Tools are dynamically loaded by slug; tool page SEO and sitemap derive from the registry.
- The starting category baseline matches the actual tool-object registry: PDF 34, Image 59, Text 11, Converter 8, Document 8 (120 total). A raw search for `section` also matches legacy category mapping constants, so counts are computed from the `TOOLS` object entries only.
- Existing image functionality already includes perspective transform, duotone, color replacement, posterize, halftone, vignette, histogram, channel mixer, seamless tile, DPI, sharpen, threshold and related operations. These are excluded as duplicates.
- Existing dependencies included React/Next, Playwright, `pdf-lib`, `pdfjs-dist`, JSZip, PapaParse and XLSX. Batch 6 added `smol-toml` for TOML 1.1 parsing; no other dependencies were added.

## Batches

| Batch | Scope | Status |
|---|---|---|
| 1 | 10 distinct image pixel-processing tools | Complete |
| 2 | 6 PDF + 4 Image tools | Complete |
| 3 | 10 Image tools | Complete |
| 4 | 4 Image + 6 PDF tools | Complete |
| 5 | 8 PDF + 2 Text tools | Complete |
| 6 | 6 Text + 4 Converter tools | Complete |
| 7 | 10 Document tools | Complete |

### Batch 1 proposed tools

1. Image Lens Distortion Correction — `image-lens-distortion`
2. Image Film Grain Generator — `image-film-grain`
3. Image Solarization — `image-solarization`
4. Image Emboss Effect — `image-emboss`
5. Image Edge Detection — `image-edge-detection`
6. Image Dithering — `image-dithering`
7. Image White Balance Correction — `image-white-balance`
8. Image Exposure Correction — `image-exposure-correction`
9. Image Levels Editor — `image-levels-editor`
10. Image Alpha Channel Extractor — `image-alpha-extractor`

### Batch 2 duplicate review and selected tools

- Duplicate candidates: PDF Booklet Maker (`pdf-booklet`), PDF N-Up Layout (`pdf-n-up`), Image Perspective Correction (`image-perspective-transform`), and Image Halftone Effect (`image-halftone`) already have working implementations; not adding duplicate registry entries.
- Same-category replacements: PDF Blank Page Detector (`pdf-blank-page-detector`), PDF Page Size Analyzer (`pdf-page-size-analyzer`), Image Transparency Cleaner (`image-transparency-cleaner`), and Image Safe Area Overlay (`image-safe-area-overlay`).
- Remaining Batch 2 candidates: PDF Poster Tiler (`pdf-poster-tiler`), PDF Mirror Pages (`pdf-mirror-pages`), PDF Page Scaling (`pdf-page-scaling`), PDF Page Alignment (`pdf-page-alignment`), Image Chromatic Aberration Effect (`image-chromatic-aberration`), Image Curves Editor (`image-curves-editor`).

### Current continuation plan (140 → 190)

The earlier roadmap objective was 200 tools in eight batches. This session follows the new user-directed 50-tool objective in five internal batches, targeting 190 live tools, while retaining the long-term 608-tool target.

Batch 3 candidates, audited against current tool titles and behavior:

1. Image Selective Color Editor — `image-selective-color`
2. Image Palette Quantizer — `image-palette-quantizer`
3. Image Alpha Mask Applicator — `image-alpha-mask-applicator`
4. Image Nine-Slice Generator — `image-nine-slice-generator`
5. Image Focus Peaking Analyzer — `image-focus-peaking`
6. SVG to PNG Converter — `svg-to-png`
7. Image Mipmap Generator — `image-mipmap-generator`
8. Image Transparent Margin Trimmer — `image-trim-transparent`
9. Image Color Blindness Simulator — `image-color-blindness-simulator`
10. Image Motion Blur Effect — `image-motion-blur`

These operations are distinct from existing image splitter, DPI changer, palette recolor, posterize, threshold, alpha extractor, background remover, cropper, blur/pixelate, and image converter tools.

### Batch 4 candidates

Image (four): Image Normal Map Generator (`image-normal-map`), Image Palette Contrast Analyzer (`image-palette-contrast`), Image Luminance Mask Generator (`image-luminance-mask`), Image Convolution Kernel Editor (`image-kernel-editor`). These differ from the existing channel splitter, alpha extractor, sharpen/blur tools, palette extraction, and color-space operations.

PDF (six): PDF Margin Adjuster (`pdf-margin-adjuster`), PDF Page Box Inspector (`pdf-page-box-inspector`), PDF Duplicate Page Detector (`pdf-duplicate-page-detector`), PDF Font Inspector (`pdf-font-inspector`), PDF Link Extractor (`pdf-link-extractor`), PDF Annotation Inspector (`pdf-annotation-inspector`). The existing annotation remover is not duplicated.

### Batch 5 candidates

PDF (eight): PDF Page Box Editor (`pdf-page-box-editor`), PDF Color Usage Analyzer (`pdf-color-usage-analyzer`), PDF Ink Coverage Estimator (`pdf-ink-coverage-estimator`), PDF Print Cost Calculator (`pdf-print-cost-calculator`), PDF Attachment Extractor (`pdf-attachment-extractor`), PDF Attachment Embedder (`pdf-attachment-embedder`), PDF Form Field Inspector (`pdf-form-field-inspector`), and PDF Form Data Exporter (`pdf-form-data-exporter`). The registry audit found no equivalent working tools; these are distinct from the existing annotation remover, flattening tool, and static page reports.

Text (two): Text N-Gram Analyzer (`text-ngram-analyzer`) and Text Concordance Generator (`text-concordance`). Neither frequency windows nor keyword-in-context concordance currently exist in the text category.

### Batch 6 candidates

Text (six): Text Readability Analyzer (`text-readability`), Text Unicode Inspector (`text-unicode-inspector`), Text Invisible Character Detector (`text-invisible-detector`), Text Unicode Normalizer (`text-unicode-normalizer`), Text Column Extractor (`text-column-extractor`), and Text Line Frequency Counter (`text-line-frequency`).

Converters (four): JSON to XML Converter (`json-to-xml`), TOML to JSON Converter (`toml-to-json`), Unix Timestamp Converter (`unix-timestamp-converter`), and Number Base Converter (`number-base-converter`). These complement the existing XML-to-JSON, YAML-to-JSON, and JSON formatting tools.

### Batch 7 candidates

Document (ten): DOCX Document Inspector (`docx-inspector`), DOCX Image Extractor (`docx-image-extractor`), DOCX Metadata Cleaner (`docx-metadata-cleaner`), DOCX Hyperlink Extractor (`docx-hyperlink-extractor`), DOCX Table Extractor (`docx-table-extractor`), XLSX Workbook Inspector (`xlsx-inspector`), XLSX Duplicate Row Remover (`xlsx-duplicate-row-remover`), XLSX Sheet Splitter (`xlsx-sheet-splitter`), XLSX Sheet Merger (`xlsx-sheet-merger`), and PPTX Media Extractor (`pptx-media-extractor`). Registry review found no same-purpose tools among the existing DOCX conversion tools.

### Batch 6 delivered tools

1. Text Readability Analyzer — `text-readability`
2. Text Unicode Inspector — `text-unicode-inspector`
3. Text Invisible Character Detector — `text-invisible-detector`
4. Text Unicode Normalizer — `text-unicode-normalizer`
5. Text Column Extractor — `text-column-extractor`
6. Text Line Frequency Counter — `text-line-frequency`
7. JSON to XML Converter — `json-to-xml`
8. TOML to JSON Converter — `toml-to-json`
9. Unix Timestamp Converter — `unix-timestamp-converter`
10. Number Base Converter — `number-base-converter`

### Batch 6 verification

- Targeted Playwright: **11/11 passed**. Ten output-correctness tests inspect exported metrics, UTF-16/code-point offsets, invisible character counts, NFKC output, quoted delimited columns, repeated-line counts, well-formed escaped XML, TOML tables/arrays/large integers, UTC epoch conversion, and exact BigInt results. The eleventh test checks canonical metadata and mobile overflow on all ten routes.
- TypeScript: `npx.cmd tsc --noEmit` passed. The four focused reruns for the first-run failures also passed.
- First run: 7/11 passed. The readability, selected-column, and line-frequency assertions initially expected incorrect fixture behavior; their expectations were corrected. The timestamp test exposed an actual browser `Intl.DateTimeFormat` exception because `dateStyle`/`timeStyle` cannot be combined with `timeZoneName`; the formatter now uses explicit date/time fields. The full batch passed after these fixes.
- New dependency: `smol-toml@1.9.1` supplies TOML 1.1 parsing, which was not otherwise available. It has no runtime dependencies; parsing rejects unsafe prototype-sensitive keys. The adapter converts out-of-safe-range integers to decimal strings and TOML dates to ISO JSON strings. The built distribution files total about 99 KB before gzip.
- Limitations: readability uses English-only word/sentence/syllable heuristics; Unicode categories are broad and official names are not resolved; invisible detection covers selected format/control/space characters, not every visually deceptive code point. Column extraction is capped at 500,000 UTF-16 code units and 100,000 rows. JSON/XML nesting is limited to 64 and 100,000 values, with invalid XML characters rejected. TOML values without a JSON equivalent (large integers and date/time types) are serialized as strings. Unix dates follow the browser's JavaScript Date limits. Base conversion accepts up to 4,096 digits using exact BigInt arithmetic.

### Batch 7 delivered tools

1. DOCX Document Inspector — `docx-inspector`
2. DOCX Image Extractor — `docx-image-extractor`
3. DOCX Metadata Cleaner — `docx-metadata-cleaner`
4. DOCX Hyperlink Extractor — `docx-hyperlink-extractor`
5. DOCX Table Extractor — `docx-table-extractor`
6. XLSX Workbook Inspector — `xlsx-inspector`
7. XLSX Duplicate Row Remover — `xlsx-duplicate-row-remover`
8. XLSX Sheet Splitter — `xlsx-sheet-splitter`
9. XLSX Sheet Merger — `xlsx-sheet-merger`
10. PPTX Media Extractor — `pptx-media-extractor`

### Batch 7 verification

- Targeted Playwright: **12/12 passed**. Tests reopen generated XLSX workbooks, split workbook ZIPs, DOCX outputs and extracted assets; verify field values, hyperlink targets, table data, formula counts, unique rows, merged headers, exact extracted image/audio bytes, canonical metadata, mobile overflow and rejection of a highly compressed ZIP bomb candidate.
- TypeScript: `npx.cmd tsc --noEmit` passed.
- First run: 11/12 passed. The XLSX formula test cell was outside the fixture's declared worksheet range and was omitted by the fixture writer. The worksheet range was corrected; the focused test and complete suite then passed. No processing defect was found.
- No dependency additions. DOCX/PPTX ZIP operations use JSZip; workbook inspection and transformations use the existing XLSX package. ZIP guards limit input to 50 MB, 2,000 entries, 50 MB per expanded entry, 150 MB total expanded data and reject suspicious expansion ratios over 200:1 for entries larger than 1 MB. Office links are reported as text and never opened; macro-enabled XLSX packages are rejected; embedded media is never executed.
- Limitations: DOCX metadata cleaning clears common core/application fields but retains custom properties and metadata embedded inside media. DOCX hyperlinks cover body links/anchors; table export contains cell text, not formatting or merged-cell layout. XLSX duplicate removal carries cell objects/formulas through but formulas referencing shifted rows require review and advanced features may be simplified by the XLSX writer. Sheet merging uses cached formula results and does not retain cell formatting. Split workbooks are written through the existing XLSX library. PPTX media extraction exports package media files as-is; no media decoding/transcoding is performed.

### Final progress

### Progress

- Completed prior batches: 2; current session batches: 5/5 complete.
- Current request: add 50 verified tools, reaching 190 live; requested final category counts PDF 54, Image 87, Text 19, Converter 12, Document 18.
- Current registry live count: 190; coming soon: 2 (excluded from live totals).
- Current registry counts: PDF 54, Image 87, Text 19, Converter 12, Document 18.
- Batch 1 verification: `npx.cmd tsc --noEmit` passed; targeted Playwright test passed (2 tests), including downloaded-image decode and alpha-mask pixel assertions; `git diff --check` passed; homepage and new-tool route both returned HTTP 200.
- First Playwright attempt: both checks failed because test file selection happened before the dropzone hydrated. Added a hydration wait and reran; 2/2 passed. This was test timing, not a processing defect.
- Known limitation: lens correction is a basic radial remap; white balance is a simple RGB temperature tint. Pixel transforms run synchronously in the browser and very large images may take noticeable time, though existing upload guards cap dimensions at 80 megapixels and 100 MB.

### Batch 2 delivered tools

1. PDF Poster Tiler — `pdf-poster-tiler`
2. PDF Mirror Pages — `pdf-mirror-pages`
3. PDF Page Scaling — `pdf-page-scaling`
4. PDF Page Alignment — `pdf-page-alignment`
5. PDF Blank Page Detector — `pdf-blank-page-detector` (replacement for duplicate PDF Booklet Maker)
6. PDF Page Size Analyzer — `pdf-page-size-analyzer` (replacement for duplicate PDF N-Up Layout)
7. Image Chromatic Aberration Effect — `image-chromatic-aberration`
8. Image Curves Editor — `image-curves-editor`
9. Image Transparency Cleaner — `image-transparency-cleaner` (replacement for duplicate Image Perspective Correction)
10. Image Safe Area Overlay — `image-safe-area-overlay` (replacement for duplicate Image Halftone Effect)

### Batch 2 verification

- Targeted Playwright: 4/4 batch tests passed. These cover outputs from all 10 tools, reopen generated PDFs with pdf-lib, verify raster dimensions and pixel values, check CSV content, verify canonical URLs, and check phone-width overflow and keyboard focus.
- Relevant existing regression suites: 33/33 existing tests passed across PDF Booklet/N-Up and other batch-50 PDF tools, batch-50 image A tools including Halftone, and Image Perspective/effects tests. Combined run: 36/36 including the three original Batch 2 tests. The expanded four-test Batch 2 suite also passed after build.
- TypeScript: `npx.cmd tsc --noEmit` passed.
- Production build: `npm.cmd run build` passed; 153 pages generated, including 140 live tool routes plus the existing site routes.
- `git diff --check`: passed.
- A first poster-tile test found that pdf-lib cannot embed a blank page with no `/Contents`; fixed by emitting same-size blank output tiles for those pages. An earlier run against the old development server also hit a stale route/HMR error; rerunning on a clean standalone server passed.
- Local verification server: standalone build running at `http://127.0.0.1:3001`; static and public assets copied into the standalone directory as required.
- Known limitations: blank-page detection is approximate visual coverage, so light content may be classified as blank. Poster tiles preserve vector content but have no overlap or cut marks. PDF mirror and page scaling update page content but leave annotations in their original positions. Page alignment fits content and scales annotations onto a selected standard page size. Image pixel operations are synchronous and capped at 30 megapixels for these four added tools; PDF uploads are capped at 100 MB, and analysis is capped at 500 pages for blank detection / 1,000 for page-size reports.
- No dependency changes. Processing remains local using existing pdf-lib, PDF.js, Canvas, React, and Next.js APIs.
- Remaining additions toward the 190-tool milestone: 0; the 190-tool objective is implemented. The long-term 608-tool target remains a separate roadmap objective.

### Batch 3 delivered tools

1. Image Selective Color Editor — `image-selective-color`
2. Image Palette Quantizer — `image-palette-quantizer`
3. Image Alpha Mask Applicator — `image-alpha-mask-applicator`
4. Image Nine-Slice Generator — `image-nine-slice-generator`
5. Image Focus Peaking Analyzer — `image-focus-peaking`
6. SVG to PNG Converter — `svg-to-png`
7. Image Mipmap Generator — `image-mipmap-generator`
8. Image Transparent Margin Trimmer — `image-trim-transparent`
9. Image Color Blindness Simulator — `image-color-blindness-simulator`
10. Image Motion Blur Effect — `image-motion-blur`

### Batch 3 verification

- Targeted Playwright: 5/5 tests passed, validating selective color, adaptive palette color count, alpha-mask pixels, nine-slice ZIP contents and dimensions, mipmap levels to 1×1, image processing pixels, SVG sanitization and PNG output, transparent trim dimensions, and motion blur output.
- TypeScript: `npx.cmd tsc --noEmit` passed.
- First test run had test setup issues (palette parameter set before upload, second mask file input moved after base selection, and download event awaited on the processing action). Fixed test sequencing and awaited the generated result's Download control; all 5 tests then passed.
- Image processing is local Canvas/JSZip. SVG handling removes scripts, embedded documents, event attributes, non-local links, and external CSS URLs; input is capped at 5 MB and 25 MP output. Image processing is capped at 25 MP.
- No dependencies added. Build/full regression are deferred to the end of the five-batch run; the current working tree is not yet production-build verified.

### Batch 4 delivered tools

1. Image Normal Map Generator — `image-normal-map`
2. Image Palette Contrast Analyzer — `image-palette-contrast`
3. Image Luminance Mask Generator — `image-luminance-mask`
4. Image Convolution Kernel Editor — `image-kernel-editor`
5. PDF Margin Adjuster — `pdf-margin-adjuster`
6. PDF Page Box Inspector — `pdf-page-box-inspector`
7. PDF Duplicate Page Detector — `pdf-duplicate-page-detector`
8. PDF Font Inspector — `pdf-font-inspector`
9. PDF Link Extractor — `pdf-link-extractor`
10. PDF Annotation Inspector — `pdf-annotation-inspector`

### Batch 4 verification

- Targeted Playwright: **11/11 passed**. Tests reopened the adjusted PDF, verified page-box coordinates and font names, confirmed duplicate-page matching, extracted URI annotations, checked image pixel transformations and dimensions, validated the contrast ratio, and verified canonical metadata and mobile overflow on all ten routes.
- TypeScript: `npx.cmd tsc --noEmit` passed.
- `git diff --check` passed.
- First test attempts exposed two issues: PDF.js returned generic font-family data and omitted the URI in link annotations, so those reports now read the PDF resource dictionaries directly through pdf-lib. Test runs also showed flaky uploads when testing multiple dynamically loaded pages in a single test; the checks are isolated per tool and wait for page network idle. A transient Next.js development-server JSON parse error disappeared after restarting the owned dev server; the final batch suite passed on the restarted server.
- Limitations: duplicate detection is a low-resolution visual estimate (maximum 300 pages). Font names and embedded status depend on available font dictionaries and may reflect abbreviated subset names. Margin adjustment translates page content but leaves annotations in their original positions. Page-box analysis reports the boxes surfaced by pdf-lib, including inherited/default boxes. Contrast analysis compares frequent quantized color bins and does not infer semantic foreground/background usage. Local pixel processing is capped at 8 megapixels, with the convolution kernel capped at 2 megapixels to keep work responsive.
- No dependencies added. Full regression and production build remain scheduled for the end of the 50-tool expansion.

### Batch 5 delivered tools

1. PDF Page Box Editor — `pdf-page-box-editor`
2. PDF Color Usage Analyzer — `pdf-color-usage-analyzer`
3. PDF Ink Coverage Estimator — `pdf-ink-coverage-estimator`
4. PDF Print Cost Calculator — `pdf-print-cost-calculator`
5. PDF Attachment Extractor — `pdf-attachment-extractor`
6. PDF Attachment Embedder — `pdf-attachment-embedder`
7. PDF Form Field Inspector — `pdf-form-field-inspector`
8. PDF Form Data Exporter — `pdf-form-data-exporter`
9. Text N-Gram Analyzer — `text-ngram-analyzer`
10. Text Concordance Generator — `text-concordance`

### Batch 5 verification

- Targeted Playwright: **11/11 passed**. Coverage includes reopening a PDF after CropBox editing; rendered color and CMYK estimate checks; print classification and per-page rates; ZIP attachment extraction; PDF name-tree attachment embedding; AcroForm text/checkbox inspection and JSON export; n-gram frequency counts; literal whole-word concordance and context; plus canonical metadata and mobile overflow across all ten routes.
- TypeScript: `npx.cmd tsc --noEmit` passed.
- `git diff --check` is scheduled with the final verification pass.
- First run: 10/11 passed. The concordance test expected an uppercase `Fox` occurrence while the fixture contained only `Foxes`; the fixture was corrected to include a standalone uppercase match, and the complete suite passed on rerun. No processing defect was found.
- Limitations: page-rendered color and print estimates sample at most 200 pages and 512 px per side; print classification uses an approximate chroma threshold. Ink coverage is an approximate RGB-to-CMYK estimate, not printer-profile output. Page-box changes do not move or scale content. Attachment extraction is capped at 100 files and 50 MB, sanitizes names and never opens extracted content. Form support is for readable AcroForm fields; XFA-only/custom fields are not interpreted. Text n-grams accept 200,000 code units and export the top 200 sequences; concordance accepts 500,000 code units and exports up to 2,000 matches.
- No dependencies added. All processing remains local.

## Final verification — 2026-12-12

- The 140-to-190 expansion is complete: five internal batches delivered 50 tools (Image +10; PDF +6 / Image +4; PDF +8 / Text +2; Text +6 / Converter +4; Document +10).
- Registry audit: 190 live tools, 2 coming-soon entries excluded, 192 unique slugs total, and all 190 live tools have component mappings. Counts: PDF 54, Image 87, Text 19, Converter 12, Document 18.
- Final-build new-tool coverage: the first two batches passed 16/16 targeted tests, and the last three batches passed 34/34 tool-output tests. Together, new-tool output tests passed 50/50. The 36/36 result below also includes two route/SEO checks.
- The first full production Playwright run completed with 707/730 passed and 23 failures. Focused reruns covered the failed cases. The Batch 5 PDF form inspector had a real production-only issue because minification renamed field constructors; it now reports stable field types using PDF-lib classes. The focused Batch 5–7 and route/SEO suite passed 36/36 after the rebuild. The local PDF.js worker suite passed 4/4 after correcting host-origin assumptions and waiting for route hydration before uploads. A persistence upload test failed once during the wider isolated rerun, then passed on its exact retry. The complete 730-test suite was not rerun after these focused fixes, so the first-run full-suite result remains 707/730.
- Other isolated reruns of the full-suite failures passed, including image-to-PDF export presets, 703-page numbering, WEBP and malformed-image handling, keyboard access, local saved-file behavior, Office export, and PDF organization. The test-only origin checks now honor `TOOLQUBE_BASE_URL`; their no-external-request assertions remain intact.
- `npx.cmd tsc --noEmit`: passed. `npm.cmd run build`: passed; Next.js generated 203 routes. `git diff --check`: passed.
- Production bundle report: 104 KB shared First Load JS; homepage 201 KB, tools index 189 KB, and dynamic tool route 114 KB. PDF.js emitted its existing Node legacy-build advisory during static generation.
- One dependency was added: `smol-toml@1.9.1` for standards-aware TOML parsing. No native binaries, external APIs, or upload services were added. Processing remains in the browser. Office archive protections cap uploaded and expanded data, attachment and archive outputs are inert, and the Office ZIP-bomb test passed.
- `npm install` reported 16 dependency advisories (12 moderate, 4 high). `npm audit --omit=dev` could not reach the npm advisory endpoint in this environment, so those advisories were not independently reviewed here.
- The production standalone preview is running at `http://127.0.0.1:3003`; homepage, sitemap, a representative route from each category, and the local CSS asset returned HTTP 200. Port 3000 belongs to an unrelated service and was left untouched.
- No commit, push, or deployment was performed. Remaining to the original 200-tool milestone: 10 tools. Long-term target: 608.

## Final 10-tool batch

- Duplicate audit found `remove-pdf-annotations`, `pdf-page-labels`, and `image-seamless-tile` already cover the proposed annotation remover, page-label editor, and seamless texture generator. Replacements: PDF Page Thumbnail Exporter (`pdf-thumbnail-exporter`), PDF Blank Page Inserter (`pdf-blank-page-inserter`), and Image Pixel-Art Outline Generator (`image-pixel-outline`). The other seven candidates were distinct.
- Added PDF Form Data Importer (`pdf-form-data-importer`), PDF Bookmark Editor (`pdf-bookmark-editor`), PDF Thumbnail Exporter, PDF Blank Page Inserter, Image Sprite Sheet Slicer (`image-sprite-sheet-slicer`), Image Pixel-Art Outline Generator, Text Template Generator (`text-template-generator`), Text Anonymizer (`text-anonymizer`), JSON to TOML Converter (`json-to-toml`), and Decimal to Fraction Converter (`decimal-to-fraction`).
- Final-batch test `qa/final-10.spec.ts`: **11/11 passed** against the production build, reopening generated PDFs, reading nested outline dictionaries, validating ZIP/PNG data, checking anonymized/template output, parsing TOML, exact fraction arithmetic, canonical metadata and mobile width.
- One first test attempt exposed a real prototype-property leak in template placeholders; lookup now requires own properties and rejects `constructor`, `prototype`, and `__proto__`. A test expectation was also corrected to inspect ToolQube's existing status toast role.
- Final category counts: PDF 58, Image 89, Text 21, Converter 14, Document 18; total **200 live tools**, plus 2 coming-soon entries excluded.
- Final production build passed and generated 213 routes. The standalone preview restarted at `http://127.0.0.1:3003`; the new build's homepage returned HTTP 200. TypeScript passed. `npm audit --json` was attempted but the npm security advisory bulk endpoint returned an error; no advisory list could be retrieved.
- Full Playwright regression against the final production build completed: **711 passed, 30 failed (741 total)**. The full run is not green. All 11 tests in `qa/final-10.spec.ts` passed in the full run. Failures are existing workflows/tests outside the final batch; several failed before reaching tool processing because controls/filenames did not appear or uploads were not accepted during the long sequential run. One actual output failure involved the mixed corrupt/valid image-to-PDF fixture leaving conversion disabled; no claim is made that all failures are flaky or fixed.
- Full-run failures: `qa/fix-step3.spec.ts:49`; `qa/fix6b.spec.ts:53,108,173`; `qa/fix6c.spec.ts:35,115`; `qa/image-compressor.spec.ts:119`; `qa/image-exif-remover.spec.ts:26`; `qa/image-flipper.spec.ts:66,72`; `qa/image-resizer.spec.ts:98,154`; `qa/image-rotator.spec.ts:85`; `qa/image-to-base64.spec.ts:55`; `qa/next-batch.spec.ts:88`; `qa/persistent-storage.spec.ts:92`; `qa/phase2a.spec.ts:75,137`; `qa/phase2b.spec.ts:113,134`; `qa/phase2d.spec.ts:105`; `qa/phase2e.spec.ts:75,108,144`; `qa/phase2f.spec.ts:42,95`; `qa/phase2g.spec.ts:143`; `qa/phase3c.spec.ts:63,151`; `qa/tools.spec.ts:104`.
- Follow-up isolation of the first listed failure, `Step3 — Image to PDF corrupt image handling › mixed batch: corrupt skipped, valid kept, output PDF has correct pages`: ran twice with one worker using `npx.cmd playwright test qa/fix-step3.spec.ts --workers=1 --grep "Step3.*mixed batch: corrupt skipped, valid kept, output PDF has correct pages"`. Both runs passed (1/1 each, 3 pages in the downloaded PDF). The previously reported full-suite failure was not reproducible in isolation; no application defect or root cause was established, and no code or assertions were changed. The current implementation rejects corrupt images before adding cards and enables conversion once valid images exist. Full-suite timing/load remains a plausible but unverified explanation, not a confirmed cause.
- Regression follow-up checkpoint: earlier listed failures passed twice each. Phase 2A TC3/TC9, Phase 2B TC6/TC8, Phase 2D TC8, Phase 2E TC4/TC7/TC9, Phase 2F TC2/TC7, and Phase 2G TC5 all passed twice in isolated one-worker runs. Phase 3C Page Numbers TC2 (6.0/6.0s) and TC8 (6.4/6.4s) also passed twice. `PDF tools › split all → ZIP with 3 PDFs` in `qa/tools.spec.ts` passed twice (6.0/5.9s). Across isolated investigations, every attempted case passed; no reproducible application defect was found and no code change was made. Most causes remain `Passed in isolation; cause unconfirmed`; Phase 2D TC8 only logs that no Remove button exists and does not assert removal. The parameterized `fix6b.spec.ts:53` location mapped to both `corrupt .pdf` and `empty .pdf`; both were run separately and passed twice. This produces 31 distinct case titles from the reported locations although the prior summary states 30 failed tests; the original machine-readable failure output is unavailable to determine whether both parameter cases were among the original failures. All recorded failure locations have been individually mapped and exercised; the complete 741-test suite has not been rerun. No TypeScript, build, security, or broader functional audit was performed in this follow-up. Next unfinished work is the broader functional/security/performance/UI/SEO audit.
- Final audit continuation (2026-12-13): Investigated Phase 2D Extract Pages TC8. The Remove control was genuinely absent; the old test conditionally skipped its assertions. Added an accessible `Remove PDF` control that clears selected pages, file state, preview, and processor result. Rewrote TC8 to require the control, assert old preview removal, upload `doc3.pdf`, and verify its three-page preview. First targeted attempt failed against stale pre-change standalone output (`Remove PDF` not found); after a fresh production build, the strengthened TC8 passed (1/1, 6.9s). `npm run build` succeeded, generated 213 routes, shared First Load JS 104 KB, home 202 KB, tools index 190 KB, dynamic tool route 114 KB. `npx tsc --noEmit` exit code 0 is captured at `audit-logs/typescript.exitcode`. `npm audit --json` exited 1 because request to `https://registry.npmjs.org/-/npm/v1/security/advisories/bulk` failed; `audit-logs/npm-audit.log` preserves the error. The 16 prior advisories remain unidentified/unverified. Homepage metadata was updated from stale “120+” to “200” tools after the build used for the currently running suite; a final fresh build is still required. Full one-worker suite logs and JSON report are targeted at `audit-logs/full-playwright-console.log` and `audit-logs/full-playwright-report.json`.
- Full-suite checkpoint at test 438/741: five failures recorded so far: `qa/final-step4.spec.ts` Organize PDF reorder (upload zone remained empty; 2-minute timeout); `qa/fix6a.spec.ts` keyboard activation across 14 routes (navigation timeout); `qa/fix6c.spec.ts` corrupt image feedback (missing `await` on `toHaveCount(0)`, a confirmed test defect, now corrected); `qa/image-compressor.spec.ts` Saved Files (fixture preview failed to appear); and `qa/pdf-to-excel.spec.ts` table conversion (fixture filename failed to appear). Errors are saved in `test-results/` and full output in `audit-logs/full-playwright-console.log`. Test-only selector synchronization in `final-step4.spec.ts` now waits for the reorder control instead of sleeping a fixed two seconds; that edit occurred after its full-suite execution.
- Full-suite final result, fresh production build, one worker: 735 passed, 6 failed, 0 skipped, 741 total; JSON stats also show 0 flaky. Duration 3,798,408 ms (~1.1 hours). JSON: `audit-logs/full-playwright-report.json`; full console: `audit-logs/full-playwright-console.log`; exit code: `audit-logs/full-playwright.exitcode` (1). Failures: `qa/final-step4.spec.ts` Organize PDF reorder; `qa/fix6a.spec.ts` keyboard activation across 14 routes; `qa/fix6c.spec.ts` corrupt image feedback (test assertion lacked `await`, now corrected); `qa/image-compressor.spec.ts` Save output appears in Saved files; `qa/pdf-to-excel.spec.ts` table PDF to XLSX; `qa/phase2e.spec.ts` rotate all pages −90° (already one of the earlier 31 cases; not rerunning it). Strengthened Phase 2D TC8 passed in this full run. Five new failures are queued for exact-title isolated diagnosis; no extra suites selected.
- Registry integrity script `audit-logs/registry-check.cjs` reports 200 live tools (58 PDF, 89 Image, 21 Text, 14 Converter, 18 Document), 2 coming-soon, 200 unique slugs, no duplicate titles/descriptions, no missing component mappings, and no missing icon mappings. Machine-readable output: `audit-logs/registry-check.json`.
- Isolated follow-up after the 735/6 full run: corrected Fix6c corrupt-image assertion passed 1/1 (6.8s; exact output in `audit-logs/fix6c-corrupt-image-isolated.log`). Organize PDF smoke passed twice after replacing the fixed wait with an explicit reorder-control wait (6.5s and 6.0s; logs under `audit-logs/final-step4-organize-*`). Keyboard activation across 14 routes passed 1/1 after changing `networkidle` to `domcontentloaded` plus visible H1 (18.2s). Image Compressor Saved Files passed twice (7.4s, 6.6s); PDF-to-Excel table conversion passed twice (5.8s, 6.3s). These two upload failures are `Passed in isolation; cause unconfirmed`; no application defect was reproduced. Phase 2E TC4 is not rerun here because it is one of the previously investigated 31 cases; its full-suite failure occurred while PDF thumbs failed to render under long-run load, whereas the prior two isolated runs passed.
- Confirmed fixes: Extract Pages now has a real Remove PDF control and TC8 covers removal/re-upload with required assertions; homepage metadata says 200 (not 120+); `fix6c.spec.ts` now awaits its existing zero-count assertion; `final-step4.spec.ts` waits for reorder UI instead of a fixed sleep; `fix6a.spec.ts` waits for DOM content plus a visible heading rather than `networkidle` on each of 14 routes. No application processing defect was reproduced among the full-run failures.
- Security source review: no upload/network API was found in app code; the only `fetch` call found reads a same-origin object URL for image DPI metadata. PDF.js worker is `/pdf.worker.min.mjs`; OCR worker/core/language assets are local under `/tesseract`, `/tesseract-core`, and `/tessdata`. Markdown/DOCX HTML renderers escape text, sanitize through fixed emitted markup and scheme-check links. Office batch parsers cap input at 50 MB, entries at 2,000, each expanded entry at 50 MB and total expansion at 150 MB; macros are not executed. Remaining risks: legacy DOCX conversion in `src/lib/docx.ts` calls `JSZip.loadAsync` without equivalent expanded-size/entry guards; the Regex Tester runs user-supplied JavaScript regex synchronously on the main thread and can be blocked by catastrophic backtracking. No dependency changes were made because npm audit could not retrieve advisory details. No large-file stress test was run.
- Final build after homepage metadata correction: `npm run build` exit 0 (`audit-logs/final-build.exitcode`); 213 routes, shared 104 KB, homepage 202 KB, tools directory 190 KB, dynamic tool route 114 KB. Final `npx tsc --noEmit` exit 0 (`audit-logs/typescript-final.exitcode`). No `lint` script is configured in package.json.
- Preview PID 14140 is running the fresh final standalone build at `http://127.0.0.1:3000`. `audit-logs/preview-smoke.json` records HTTP 200 for homepage, tools directory, robots, sitemap, representative routes in all five categories and local PDF/OCR worker assets; the sitemap has exactly 200 live tool URLs. Tool pages include canonical URLs and titles. The homepage now includes the 200-tool meta description.
- One final one-worker Playwright run is being started against the corrected tests and fresh final build; it will produce separate `audit-logs/full-playwright-final-console.log`, `.json`, and `.exitcode`. The prior full run remains 735/6/0 skipped; do not overwrite those results.
- `npx.cmd tsc --noEmit`: passed. Fresh `npm.cmd run build`: passed and generated 213 routes. `git diff --check`: passed. Full suite includes registry route coverage and responsive/SEO checks; the routes for all 200 live tools are mapped, with 2 coming-soon entries excluded.
- Production preview: `http://127.0.0.1:3003` returned HTTP 200 for homepage, sitemap, and representative final-batch routes in PDF, Image, Text, and Converter categories. The standalone preview remains running. Port 3000 is unrelated and untouched.
- Dependency audit: `npm audit --json` failed because `https://registry.npmjs.org/-/npm/v1/security/advisories/bulk` was unreachable. The previous install reported 16 advisories (12 moderate, 4 high), but the affected package names, production/development classification, and compatible fixes could not be retrieved or verified. No `npm audit fix` was run.
- Known feature limits: PDF form importer supports supported AcroForm fields, not XFA; bookmark editing preserves supported internal destinations but drops unsupported actions; thumbnails are reduced-resolution JPEGs, capped at 100 pages/50 MB; sprite slicing is capped at 500 frames/25 MP; pixel outlines are capped at 25 MP; anonymization recognizes common email, phone and IPv4 patterns but cannot guarantee complete anonymization; JSON-to-TOML rejects null and unsupported object-array structures; decimal-to-fraction repeating decimals must be explicitly entered.
- Final verified status: 200 live tools (PDF 58, Image 89, Text 21, Converter 14, Document 18), 2 coming-soon excluded; original 80-tool expansion complete. No dependencies were added for this final batch. No commit, push, or deployment was performed. The working tree contains the listed prior and current local changes.
- Final verification completed (2026-12-13): the second fresh-production-build Playwright run used one worker and completed all 741 tests in 18,654,217 ms (~5h11m). Actual result: **731 passed, 10 failed, 0 skipped, 0 flaky**, process exit code 1. JSON stats: `audit-logs/full-playwright-final.json`; complete console: `audit-logs/full-playwright-final-console.log`; exit code: `audit-logs/full-playwright-final.exitcode` (`1`). Phase 2D TC8 removal/re-upload passed in the full run. Desktop/tablet/mobile overflow and accessibility smoke sweeps passed.
- Full-run failures and evidence: Character Counter limit failed during page setup (120-second timeout); Final Step10 waited 5 seconds for the filechooser after Enter; HTML-to-DOCX preview lacked the expected H1 (the error snapshot retained the typed textarea value but showed the default preview and disabled Convert button); Phase 2A TC3 had no uploaded file row; Phase 2E TC1/TC3 could not find page-pick/180-degree controls, and TC4 timed out in the upload helper; Phase 3A TC3 could not find the per-image rotate control; Phase 3C TC4 did not show the uploaded filename; `qa/tools.spec.ts` watermark smoke did not expose its text input. The HTML-to-DOCX, Phase 2A TC3, and Phase 2E TC4 cases were among the previously investigated cases and were not rerun individually. The remaining seven exact test titles were each rerun twice with one worker; all 14 isolated executions passed. Logs are `audit-logs/isolated-final-*.log` and `audit-logs/isolated-final-*-rerun.log`. No application processing defect was reproduced. The HTML-to-DOCX snapshot is consistent with a hydration/timing race; the other full-run upload/control failures remain unconfirmed and appear only in the long suite. These full-suite failures remain unresolved in the aggregate run and are not claimed as fixed.
- Phase 2D TC8 fix: `ExtractTool` now has an accessible Remove PDF control that clears the selected file, page selection and result; TC8 requires the control, verifies the previous file and thumbnails disappear, uploads `doc3.pdf`, then verifies its three-page preview. The test passed in targeted execution and in the complete suite. No tool was added.
- Other confirmed test/metadata fixes in this audit: `qa/fix6c.spec.ts` now awaits its existing zero-count assertion; `qa/final-step4.spec.ts` waits for the reorder control instead of sleeping two seconds; `qa/fix6a.spec.ts` uses `domcontentloaded` and waits for the route heading instead of waiting for network idle across 14 routes; the homepage description now states 200 tools. These changes do not weaken assertions or alter the theme.
- Registry/route/SEO verification: static registry report `audit-logs/registry-check.json` shows 200 live tools (PDF 58, Image 89, Text 21, Converter 14, Document 18), two coming-soon entries excluded, 200 unique slugs, no duplicate titles/descriptions, and no missing icon/component mappings. The full route sweep and all six viewport overflow sweeps passed. Search/category and sitemap tests passed. Final sitemap contains exactly 200 tool URLs; representative category tool routes return HTTP 200 with title and canonical metadata. The legacy `pdfnova.app` canonical domain remains by AGENTS.md compatibility instruction.
- Build and runtime verification: `npx tsc --noEmit` passed (exit 0, `audit-logs/typescript-final.exitcode`); fresh `npm run build` passed (exit 0, `audit-logs/final-build.exitcode`), generating 213 routes. Bundle output reported shared First Load JS 104 KB, home 202 KB, tools index 190 KB and dynamic tool route 114 KB. `package.json` has no lint script. Standalone server PID 14140 remains listening on port 3000; final smoke report `audit-logs/preview-smoke-final.json` records HTTP 200 for homepage, tools directory, robots.txt, sitemap, representative routes in all categories and local PDF/OCR workers. Preview: `http://127.0.0.1:3000`.
- Dependency security audit: `npm audit --json` exited 1 because the request to `https://registry.npmjs.org/-/npm/v1/security/advisories/bulk` failed; npm also could not write its diagnostic log under the user npm cache. The previously reported 16 advisories (12 moderate, 4 high) therefore remain unverified by package/version, severity detail, production exposure or compatible fix. No `npm audit fix` or dependency upgrades were made; this is not a security clearance.
- Application security review: no upload API or third-party processing request was found; processing is local, and the only reviewed fetch reads a same-origin object URL. PDF.js and OCR worker assets are served locally. HTML/Markdown renderers escape or sanitize content and constrain URL schemes; Office packages are not executed and the batch parsers cap input (50 MB), entries (2,000), expanded entry size (50 MB) and total expansion (150 MB). Remaining risks: legacy `parseDocx` uses JSZip without equivalent expanded-size/entry guards; user regexes execute synchronously and can cause catastrophic backtracking. No large-file stress test was run. Object URL source scan found create/revoke coverage in shared and representative tools, but was not a browser lifecycle audit of every component.
- Functional/performance/UI coverage: the 741-test suite validates output structures and calculations across the existing tool workflows; registry and responsive sweeps cover all 200 routes. This is not exhaustive operation-by-operation testing of every setting on every tool. Existing heap observation rose from 2.6 MB to 28.1 MB after three sequential PDF operations; no sustained large-file or multi-hour memory test was run. Individual tool chunks remain lazy-loaded (200 dynamic mappings). Six viewport sizes (1920, 1366, 1024, 768, 430 and 390 px widths) reported no horizontal overflow; accessibility smoke checks for labels, headings, focus, keyboard and live regions passed. Keyboard file-picker activation also passed twice in isolated execution despite its long-run timeout.
- Remaining documented feature limits include RC4/AES-128 PDF encryption support only (AES-256/PDF 2.0 R=5/6 is rejected), PDF poster tiles without overlap or cut marks, AcroForm-focused form support (not XFA), annotation positions that may not follow some page-content transformations, reduced-resolution/capped PDF thumbnails, pattern-based text anonymization (not complete anonymization), Regex Tester main-thread backtracking risk, DOCX custom/media metadata retention, and English-only bundled OCR data. XLSX duplicate removal carries formulas but formulas referencing shifted rows need review and advanced features may be simplified; sheet merging uses cached formula values and does not retain formatting. Large-image processing has per-tool limits (roughly 25–80 MP and up to 100 MB input, depending on the tool) and can still use substantial browser memory. Other unsupported inputs remain described in the existing tool interfaces. Electron launch remains blocked by this machine's Device Guard; no Electron binary was launched and no security setting was changed. Static standalone build completed; Vercel compatibility was not verified and no deployment was performed.
- Final working tree: uncommitted changes remain, including pre-existing tool-expansion implementation and tests, the audit changes above, and `audit-logs/`. `git diff --check` reported no whitespace errors (only existing LF/CRLF conversion warnings). No commit, push or deployment was made.

## Final stability/security fixes — checkpoint 2026-12-13

- Current task resumed from the 731 passed / 10 failed result. `playwright.config.ts` uses one worker and zero retries but does not retain traces; the previous `test-results` error contexts were overwritten by subsequent isolated runs. The full console and JSON remain available. The failures show absent client state or missing file/control UI rather than processing exceptions. Add failure trace retention and a client/tool readiness marker, then synchronize relevant QA paths against it.
- Npm configuration uses `https://registry.npmjs.org/`, with cache configured to `C:\Users\Jatin Thakur\AppData\Local\npm-cache`. TCP 443 to registry.npmjs.org failed for all resolved addresses. The default cache directory exists and its ACL grants the logged-in principal FullControl, but npm’s diagnostic log write still returned EACCES. A retry using the writable project-local cache `audit-logs/npm-cache-local` also failed at the advisory bulk endpoint (exit 1); `npm ping` failed (exit 1). Detailed verbose logs are in `audit-logs/npm-audit-local-cache.log`, `audit-logs/npm-ping-local-cache.log`, and the project-local cache `_logs`. The 16 advisories remain unavailable; no TLS setting was changed.
- Investigating shared readiness/resource causes, regex worker isolation, shared Office ZIP validation for legacy DOCX parsing, and bounded memory/resource checks. No code changes for these items have been applied yet.

### Stability and security follow-up checkpoint (2026-12-13)

- TypeScript verification via npx.cmd tsc --noEmit passed with exit 0; captured at audit-logs/stability-typescript-final.log and .exitcode. A fresh npm.cmd run build also passed with exit 0 at audit-logs/stability-build-final.log and .exitcode, generating 213 routes (shared First Load JS 104 KB, home 202 KB, tools index 190 KB, dynamic tool route 114 KB). This build predates the newest upload-readiness marker and must be rebuilt.
- Preview PID 26048 serves that build at http://127.0.0.1:3000. Homepage, tools directory, sitemap, robots.txt, local PDF worker and regex worker all returned HTTP 200; reports are audit-logs/preview-smoke-stability-final.json and audit-logs/standalone-assets-final.json.
- Added retained traces and failure screenshots to Playwright config. Added a client hydration gate, lazy-tool readiness marker, and QA readiness helpers to address acting on server-rendered or loading controls. The first targeted 22-test run against the fresh build produced 19 passed and 3 failed (exit 1), with complete console and JSON at audit-logs/security-resource-final-console.log and audit-logs/security-resource-final.json.
- Targeted run evidence: the regex pathological-pattern test kept the UI responsive, surfaced the bounded timeout, then completed its normal-regex check; its 120-second failure was a stale getByLabel("Test string") selector (the textarea is not labelled that way), now replaced with the textarea locator. The image processing test generated toolqube-images-grid.pdf; clearing inputs removed the preview, while the existing result metadata correctly remained. Its partial-text assertion was stale and now checks the named preview image instead. These two test fixes await rerun.
- DOCX suite: 13 of 14 passed, including valid extraction, oversized declaration rejection, traversal rejection, DTD/entity rejection, high-compression ZIP-bomb rejection and over-2,000-entry rejection. The one failed upload test had passed app/tool readiness markers and Playwright's setInputFiles, but the file row did not appear; the retained trace has no page error. Root cause remains unconfirmed. Added a per-UploadZone handler-ready attribute and made the tool gate wait for it; a fresh build and rerun are pending.
- PDF resource stress passed three rotations/navigation cycles with created=1, terminated=1, active=0. Image and sprite lifecycle checks are pending after the test-selector correction.
- Regex execution is now isolated in a local worker with a 2.5-second timeout, explicit cancellation, pattern/input limits, worker termination cleanup and a 1,000,000-character output cap checked during replacement assembly. Capture replacement, invalid-pattern, find/replace cancellation and output-bound tests passed in this run; final rerun remains pending.
- npm.cmd --cache audit-logs/npm-cache-local audit --json exited 1; exact output is audit-logs/npm-audit-final.log and .exitcode. Registry DNS resolves, but TCP 443 to all returned IPv4/IPv6 addresses fails. Npm config has no proxy, strict-ssl=true, and uses https://registry.npmjs.org/. The default cache ACL grants FullControl, but its diagnostic write is denied in this sandbox; project-local cache permits the diagnostic log and confirms the blocked endpoint. The 16 previous advisories remain unidentified and unverified; no dependency change or TLS relaxation was made.
- Latest source edits after the successful build are UploadZone per-input readiness and a ToolReadyRoot check for it. Rebuild, targeted rerun, full 741-test Playwright run, final registry integrity check, and git diff --check remain.

- Post-readiness verification: TypeScript passed again after the upload marker change (exit 0, audit-logs/stability-typescript-post-readiness.log). A new production build passed (exit 0, audit-logs/stability-build-post-readiness.log), 213 routes, shared First Load JS 104 KB, home 202 KB, tools index 190 KB, dynamic tool route 114 KB. The current standalone server PID 15616 on port 3000 serves this build.
- Post-build smoke verification passed HTTP 200 for home, tools index, sitemap, robots.txt, local PDF.js worker, regex worker, Rotate PDF, Image to PDF, Regex Tester, and DOCX to Text. Report: audit-logs/preview-smoke-post-readiness.json.
- The three failures from the first focused run were rerun after the fixes: DOCX word/character counts, pathological regex timeout and recovery, and repeated image processing/removal/unmount. Result: 3 passed, 0 failed in 33.5 seconds, exit 0; console and JSON are audit-logs/stability-targeted-rerun-console.log and audit-logs/stability-targeted-rerun.json.
- Image lifecycle result: created=8, revoked=8, active=0 across two small images and a supported 4 MP image, removal, and unmount. Heap samples were 13.4 MB for all three processing cycles. PDF thumbnail worker lifecycle remains created=1, terminated=1, active=0 after three PDF operations and route changes. The sprite preview lifecycle case passed in the prior focused run.
- The full focused run before the final selector/readiness changes had 19/22 pass. The only failures were the upload test and two stale assertions/selectors described above. Their post-fix rerun passed. The remaining DOCX tests and new malicious archive tests passed in that first run. The full 741-test production regression is now starting; its results are not yet known.
- Full-suite progress checkpoint: the fresh-build, one-worker Playwright run reached test 107/754 with no failures recorded. Complete live console remains at audit-logs/full-playwright-stability-final-console.log; JSON and exit code will be written at completion. Current preview remains PID 15616 on port 3000. Next action: continue the same run without restarting or clearing its output.

### Aggregate regression investigation checkpoint (2026-12-13)

- The one-worker full production Playwright run completed with **750 passed, 4 failed, 0 skipped (754 total)**, exit code 3. Complete captured output: `audit-logs/full-playwright-stability-final-console.log`; JSON: `audit-logs/full-playwright-stability-final.json`; exit code: `audit-logs/full-playwright-stability-final.exitcode`.
- Three failures were test synchronization/selector defects, not processing defects: `qa/fix6c.spec.ts` subscribed to the ZIP download after clicking and included an arbitrary 100 ms wait; it now subscribes before the click. `qa/next-batch.spec.ts` used ambiguous partial text (`Genuine DOCX`) that matched both page description and result metadata; it now matches the exact result label. `qa/ui.spec.ts` attempted keyboard focus before the hydration gate released; it now waits for `data-app-ready`.
- `qa/resource-stability.spec.ts` reported 16 active sprite preview URLs after the route changed. The tool previously relied on passive unmount cleanup. The implementation now tracks owned preview URLs, clears them when the pathname leaves the tool (including a cached route), revokes on unmount and reset, cancels an in-flight slice when the route changes, closes ImageBitmap resources, and zeros canvas backing stores in `finally` blocks. Targeted verification and the complete rerun remain pending.
- `npx.cmd tsc --noEmit` after these changes exited 0; captured in `audit-logs/stability-typescript-post-resource-fix.log` and `.exitcode`.
- The fresh-build full regression must be rerun after targeted checks. npm advisory data is still unavailable: the project-local-cache retry of `npm audit --json` exited 1 because TCP access to `https://registry.npmjs.org/-/npm/v1/security/advisories/bulk` fails; the 16 prior advisories (12 moderate, 4 high) remain unidentified/unverified.

- Rebuilt after the sprite lifecycle fix: `npm.cmd run build` completed successfully with exit code 0 (`audit-logs/stability-build-post-resource-fix.log`, `.exitcode`). Next.js generated all 213 static routes; shared First Load JS remains 104 KB, home 202 KB, tools index 190 KB, and dynamic tool route 114 KB. Standalone assets must be copied and the preview restarted before route tests.

- Fresh-build targeted rerun of the four aggregate failures passed **4/4**, one worker, exit 0. Exact output and JSON are `audit-logs/stability-failure-rerun-console.log` and `audit-logs/stability-failure-rerun.json`; exit code is `audit-logs/stability-failure-rerun.exitcode`. The runs verified that the ZIP download listener is active before the click, the exact DOCX metadata label is unique, hydration completes before keyboard focus, and the sprite preview lifecycle returns to zero active URLs after route navigation.

- Fresh-build security/resource rerun completed with **34 passed, 0 failed, 0 skipped**, one worker, exit 0. Full console/JSON: `audit-logs/security-resource-final-rerun-console.log` and `audit-logs/security-resource-final-rerun.json`; exit: `.exitcode`. Coverage includes regex capture/replacement, invalid patterns, catastrophic backtracking timeout and recovery, cancellation, output caps; legacy DOCX valid/corrupt extraction, declared expanded-size and compression-ratio ZIP-bomb defenses, 2,000-entry cap, traversal and DTD/entity rejection; Office outputs; PDF worker lifecycle; repeated image processing/removal; and sprite preview replacement/navigation cleanup. Measured image cycles had created=8/revoked=8/active=0 with steady 15.2 MB heap samples; PDF lifecycle had created=1/terminated=1/active=0.

- Registry and route verification passed: `audit-logs/registry-check-final.json` reports 200 live tools (PDF 58, Image 89, Text 21, Converter 14, Document 18), two coming-soon tools, 200 unique slugs, no duplicate titles/descriptions, and no missing component or icon mappings. `audit-logs/route-integrity-final.json` checked every live route: 200/200 returned HTTP 200, canonical URLs matched, no H1 was missing, every live slug appeared in sitemap.xml, and the sitemap contained 204 URLs. Supporting exit codes are in the paired `.exitcode` files.
- Starting the final full Playwright run against the fresh production standalone build with one worker. Results will be written to `audit-logs/full-playwright-stability-complete-console.log`, `audit-logs/full-playwright-stability-complete.json`, and `.exitcode`.

- Final full regression progress checkpoint: 201/754 tests passed so far, no failures observed. Live output remains in `audit-logs/full-playwright-stability-complete-console.log`; one-worker production run is still active against PID 16664 on port 3000.

- Aggregate run checkpoint at test 215: 214 passed and one failed. The new failure is `qa/fix-step1.spec.ts` â€” `repeated conversions at all presets; valid JPG + ZIP downloads`. The retained error context confirms the ZIP button was clicked before the test registered `waitForEvent("download")`, then the listener waited until the 120-second test timeout. The three preset JPG downloads had succeeded. Fixed only event synchronization by registering the download wait before clicking the ZIP button; the current run already loaded the prior test code, so targeted and complete reruns remain necessary.

- Completed fresh-build full Playwright run: **753 passed, 1 failed, 0 skipped (754 total)**, exit code 1. Console/JSON: `audit-logs/full-playwright-stability-complete-console.log` and `.json`; exit code `.exitcode`. The sole failure was `qa/fix-step1.spec.ts` `repeated conversions at all presets; valid JPG + ZIP downloads`. Its trace/error context shows all three JPG downloads succeeded, then the test clicked ZIP before registering its download listener and timed out. This was a test event-ordering defect, not a product processing failure. Registered the listener before the click. Running the exact corrected test and then a complete suite again.
- Exact corrected rerun `qa/fix-step1.spec.ts` passed **1/1**, exit 0. It completed Standard/High/Ultra JPG conversion, validated the downloaded JPEG bytes and dimensions, then downloaded and verified the ZIP package. Captured in `audit-logs/fix-step1-download-rerun-console.log`, `.json`, and `.exitcode`.
- Final TypeScript verification exited 0 (`audit-logs/stability-typescript-final.log` / `.exitcode`). `git diff --check` exited 0 (`audit-logs/git-diff-check-final.log` / `.exitcode`); Git emitted only pre-existing LF/CRLF conversion warnings.
- Starting a second complete production Playwright run after the corrected ZIP event ordering. It uses the already verified fresh production build, one worker, and saves to `audit-logs/full-playwright-stability-final-pass-console.log`, `.json`, and `.exitcode`.

- Final full regression progress: 205/754 tests passed with no failures so far; the corrected `fix-step1` event synchronization has not failed in this run. Live logs: `audit-logs/full-playwright-stability-final-pass-console.log` and `.json`.
- Final full regression checkpoint around test 255: 253 passed and 2 failed so far. In addition to the pre-fix ZIP listener failure, `qa/fix6d.spec.ts` mobile keyboard test attempted to focus and press Enter before the client readiness gate released the page; its retained error context shows the menu never opened. Added `waitForAppReady` before keyboard activation; assertions remain intact. The muted-contrast test also failed using direct class mutation before readiness and a fixed sleep; it now waits for hydration, uses the real theme toggle, keeps the >=4.5 assertion, and logs foreground/background details. Both fixes were applied after those tests were loaded by the current run, so they require targeted rerun and another full run.
- Final full-run checkpoint: 518/754 passed, 2 failures recorded (the missed ZIP listener and the two pre-readiness UI tests counted as two); no additional failures observed. PDF merge/split/organize/extract/rotation workflows are passing under aggregate load.
- The second final-suite run completed with **752 passed, 2 failed, 0 skipped (754 total)**, exit 1 (`audit-logs/full-playwright-stability-final-pass-console.log` / `.json` / `.exitcode`). Both failures were readiness defects in old UI tests: muted contrast forced a DOM class before `next-themes` had hydrated; mobile keyboard activation focused and pressed Enter on the intentionally inert pre-hydration menu trigger. Updated both tests to wait on `data-app-ready`; the contrast test now uses the actual theme toggle and retains its 4.5:1 assertion.
- Corrected targeted rerun passed **2/2** (`audit-logs/ui-readiness-rerun-console.log` / `.json` / `.exitcode`). Measured minimum muted text contrast: light home/tools/tool routes 5.54/4.82/5.54/5.54; dark 6.58/4.70/6.58/6.58. The mobile menu keyboard interaction also passed. These were test readiness defects; no palette change was needed.

- After correcting the two UI test readiness checks: TypeScript exit 0; git diff --check exit 0. Starting the final full Playwright suite against the fresh production build, one worker, output in udit-logs/full-playwright-final-verified-console.log, .json, and .exitcode.


### Final stability and security verification � 2026-12-14

- Resumed with the existing uncommitted audit work intact. The audit artifacts are under `audit-logs/`; there are no root-level `full-playwright-final-console.log`, `full-playwright-final.json`, or `npm-audit.log` files. Read the corresponding saved logs and verified that the project-local npm cache permits diagnostics but the advisory bulk endpoint remains unreachable. `npm cache verify --cache audit-logs/npm-cache-local` passes (cache is empty); `npm ls --omit=dev --depth=0` passes and lists 19 production dependencies. No security advisories could be retrieved, so the existing 12 moderate / 4 high count remains unverified and dependencies were not changed for speculative fixes.
- Port 3000 belongs to an unrelated CardioAI site (HTTP 200, CardioAI page title); it was left untouched. The ToolQube production standalone server was started on `http://127.0.0.1:3001` after ensuring its static/public assets were present.
- Final smoke checks against the standalone server returned HTTP 200 for `/`, `/tools`, `/sitemap.xml`, `/pdf.worker.min.mjs`, `/regex-worker.js`, `/tools/rotate-pdf`, `/tools/image-to-pdf`, `/tools/regex-tester`, and `/tools/docx-to-text`. Details: `audit-logs/preview-smoke-final.json`.
- Registry integrity report confirms 200 live tools (PDF 58, Image 89, Text 21, Converter 14, Document 18), 200 unique slugs, no duplicate title/description, and complete component/icon mappings (`audit-logs/registry-check-final.json`).
- Final TypeScript check (`npx.cmd tsc --noEmit`) and `git diff --check` both pass; reports: `audit-logs/typescript-final.*` and `audit-logs/git-diff-check-final.*`.
- A final one-worker Playwright run against the production standalone build is in progress at `http://127.0.0.1:3001`; console and JSON output are being captured in `audit-logs/full-playwright-final-console.log` and `audit-logs/full-playwright-final.json`. The previous audit checkpoint records the focused 34/34 regex, DOCX safety and memory/resource suite, plus passing reruns for the aggregate readiness/event-order failures. Final aggregate result will be added when the current run completes.

### Final stability/security results � 2026-12-14 (complete)

- Full Playwright regression against the freshly rebuilt production standalone server completed with **754 passed, 0 failed, 0 skipped, 0 flaky** in 38.8 minutes, one worker. Microsoft Edge was used because the expected Playwright Chromium headless executable (`chromium_headless_shell-1255`) was absent from the local browser cache; its install could not restore Chromium. The Edge Chromium run passed the focused regex tests and the full suite. Reports: `audit-logs/full-playwright-final-console.log`, `audit-logs/full-playwright-final.json`, and `.exitcode` (0).
- Regression causes were confirmed from failure snapshots/traces. The prior aggregate suite failures included test event-order defects (download listeners registered after clicks), UI actions before hydration, and actions before the lazy tool/upload handlers were ready. Tests now wait for the app, tool root, and UploadZone readiness markers where needed; keyboard/theme checks wait for `data-app-ready`; download listeners subscribe before triggering downloads. The final readiness gap in `qa/final-step10.spec.ts` was fixed after the fresh build run, and its targeted keyboard suite passed 2/2. The final 754-test suite then passed.
- A separate intermediate aggregate run encountered a stopped standalone server; affected routes showed �can't reach this page.� The background-launched server had exited without a captured Node error. The final run kept the server in a monitored foreground session, where it stayed alive through all 754 tests, continued returning HTTP 200, and used roughly 21�120 MB working set at sampled intervals (memory fell after high-water periods). Process-lifetime cause is not conclusively identified, but the foreground launch eliminated the observed outage.
- Regex operations that execute user patterns now run in `public/regex-worker.js` through `src/lib/use-regex-worker.ts`, with worker termination after the bounded 2.5-second execution window, explicit cancellation, invalid-pattern errors, 2,048-character pattern / 200,000-character input limits, 500-match cap, and 1,000,000-character output cap. Regression coverage includes normal captures/replacements, invalid patterns, catastrophic backtracking, cancellation/recovery and output limits. Focused regex suite: 5/5 passed.
- Legacy DOCX parsing now uses the shared `src/lib/office-zip.ts` checks before inflation: 50 MB input, 2,000 entries, 50 MB per expanded entry, 150 MB total, suspicious compression ratio checks, duplicate/unsafe filename rejection, ZIP64/multidisk/encrypted/symlink rejection, then JSZip metadata checks. XML uses the safe parser with DTD/entity rejection. Valid, malformed, traversal, entity and ZIP-bomb fixtures passed in the focused security suite.
- Bounded resource checks passed: PDF worker created/terminated 1/1 with zero active workers; image preview URL lifecycle created/revoked 8/8 with zero active URLs across removal, supported 4 MP image processing and unmount. Sprite URLs return to zero on replacement/navigation. Repeated three-PDF heap sample moved from 2.9 MB to 21.9 MB; no sustained retained-resource leak was reproduced. Full resource tests are included in the final suite.
- Final clean build passed (`npm.cmd run build`, exit 0), producing 213 routes with all 200 live tool slugs. `npx.cmd tsc --noEmit` and `git diff --check` both pass. Registry integrity confirms PDF 58, Image 89, Text 21, Converter 14, Document 18 (200 live), 200 unique slugs, no duplicate titles/descriptions and complete component/icon mappings. Fresh-build route smoke checks returned HTTP 200 for homepage, tools directory, sitemap, local PDF.js worker, regex worker and representative PDF/image/text/DOCX tools.
- Dependency audit remains **unverified**. Registry is configured as `https://registry.npmjs.org/` with TLS verification on and no proxy; DNS resolves but TCP 443/bulk advisory access fails. The default npm cache has a permissions/logging denial; the project-local cache allows diagnostics but is empty (`npm cache verify` passes). `npm audit --json` therefore returned endpoint failure; the earlier 12 moderate and 4 high advisory IDs, affected dependency paths and production exposure remain unknown. No `audit fix --force`, TLS change or speculative dependency update was made. Production dependency inventory was captured at `audit-logs/production-dependencies-final.log`.
- Port 3000 is occupied by an unrelated CardioAI site and was left running. The verified latest standalone ToolQube server is kept alive in a foreground session at `http://127.0.0.1:3001` (PID recorded in `audit-logs/preview-final.pid`). Final smoke: HTTP 200; console startup warning is the existing PDF.js legacy-build notice.
- Final detailed evidence remains in `audit-logs/`: `preview-smoke-final.json`, `registry-check-final.json`, `route-integrity-final.json`, `security-resource-final-rerun.json`, `npm-audit-final.log`, `npm-cache-verify-final.log`, `production-dependencies-final.log`, `build-final.log`, `typescript-final.log`, `git-diff-check-final.log`, plus full console and JSON reports.
