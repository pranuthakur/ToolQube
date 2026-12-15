# ToolQube Mission 350 — 300 to 350 live tools

## Baseline and preservation

- Verified with `node scripts/check-registry.mjs 300`: PDF 81, Image 108, Text 37, Converter 27, Document 47; 300 live and 2 coming soon.
- Existing 867-test regression and Mission 300 checks are historical results in `TOOL_EXPANSION_300.md`; they have not been rerun for this mission.
- The working tree was already substantially modified before Mission 350. Existing changes are preserved; do not revert or overwrite those files.
- No Mission 350 candidate slug, title, or implementation was present in the 300-tool registry at inspection time. Category allocation remains 12 PDF, 8 Image, 8 Text, 7 Converter, 15 Document.

## Planned tools and duplicate review

Candidate names and slugs, compared against the existing registry:

- PDF (12): `pdf-page-label-inspector`, `pdf-bookmark-validator`, `pdf-font-usage-mapper`, `pdf-page-resource-inspector`, `pdf-annotation-exporter`, `pdf-annotation-type-filter`, `pdf-form-required-field-checker`, `pdf-form-field-property-editor`, `pdf-page-order-comparator`, `pdf-page-range-extractor-by-size`, `pdf-document-structure-inspector`, `pdf-print-settings-editor`.
- Image (8): `image-frequency-separation`, `image-guided-filter`, `image-local-contrast-enhancer`, `image-gradient-magnitude-analyzer`, `image-symmetry-analyzer`, `image-noise-level-estimator`, `image-seam-detector`, `image-color-temperature-estimator`.
- Text (8): `text-repeated-phrase-finder`, `text-longest-common-subsequence`, `text-levenshtein-distance-calculator`, `text-punctuation-analyzer`, `text-number-extractor`, `text-email-extractor`, `text-url-extractor`, `text-markdown-heading-renumberer`.
- Converter (7): `webvtt-to-srt`, `srt-to-plain-text`, `json-to-url-query-string`, `url-query-string-to-json`, `json-to-java-properties`, `java-properties-to-json`, `rgb-to-cmyk`.
- Document (15): `docx-content-control-inspector`, `docx-hyperlink-remover`, `docx-image-inventory`, `docx-font-usage-inspector`, `docx-language-inspector`, `docx-empty-paragraph-cleaner`, `docx-page-break-inspector`, `xlsx-cell-comment-extractor`, `xlsx-cell-comment-remover`, `xlsx-hyperlink-inspector`, `xlsx-formula-to-value`, `xlsx-row-column-visibility-editor`, `xlsx-freeze-pane-editor`, `pptx-slide-layout-inspector`, `pptx-alternative-text-inspector`.

All 50 names are new relative to the registry. No same-category duplicate replacement is currently required. PDF resource/font inventory and DOCX image/font inventory are scoped to their respective file formats and are separate from existing general inspectors.

## Batch checkpoints

| Checkpoint | PDF / Image / Text / Converter / Document | Total | Functional tests | TypeScript | Registry |
|---|---:|---:|---|---|---|
| Starting baseline | 81 / 108 / 37 / 27 / 47 | 300 | Prior Mission 300 only; not rerun | Historical pass | Pass at 300 |
| Batch 1 |  | 310 | Pending | Pending | Pending |
| Batch 2 |  | 320 | Pending | Pending | Pending |
| Batch 3 |  | 330 | Pending | Pending | Pending |
| Batch 4 |  | 340 | Pending | Pending | Pending |
| Batch 5 |  | 350 | Pending | Pending | Pending |

## Changed files, affected functionality, limitations

To be updated as implementation proceeds. Current Mission 350 implementation has not yet changed application files. Existing working-tree changes predate this mission and are not attributed to it.

## Verification and outstanding work

- Registry baseline check: passed, 300 mappings, 2 coming-soon, no duplicate metadata, icon gaps, or missing mappings.
- Candidate functional implementation and all five batches: not yet completed.
- Existing test groups have not been rerun. Full regression is deferred unless the change impact requires escalation.
- Known limitation: none assessed yet; tool-specific limitations must be documented before release.

## Mission 350 progress checkpoint — 2026-12-15

- Implemented and registered 15 of 50 tools: the eight Text candidates and seven Converter candidates (internal requested Batch 3 and the non-subtitle part of Batch 4; subtitle converters are also implemented here).
- Current category counts: PDF 81, Image 108, Text 45, Converter 34, Document 47 = 315 live, 2 coming soon.
- Added `src/lib/mission350-text.ts` with bounded phrase, LCS, Levenshtein, Unicode punctuation, number/email/URL extraction, Markdown heading renumbering, WebVTT/SRT conversion, safe query conversion, Java-properties conversion and mathematical RGB-to-CMYK processing. Structured parsing rejects prototype-sensitive keys; comparisons and output/input lengths have explicit caps.
- Added lazy UI components in `src/components/tools/mission350-text-converter.tsx`; registered routes in `src/lib/tools.ts` and `src/components/tools/tool-runner.tsx`.
- Added `qa/mission350-text-converter.spec.ts`: all 12 direct processing tests pass after fixing continuation-line whitespace in Java Properties parsing. Cases cover valid output, malformed timestamps, operation bounds, duplicate properties, prototype keys and invalid RGB values.
- `npx.cmd tsc --noEmit` passes. `node scripts/check-registry.mjs 315` passes with 315 live entries/mappings, two coming-soon entries, no duplicates, missing mappings, extra mappings, or icon gaps. `git diff --check` passes (only existing LF/CRLF warnings).
- No dependencies were added. Existing Mission 300 tests were not rerun; full regression remains deferred. The 12 new tests are the only tests executed for Mission 350 so far.
- Changed files attributable to Mission 350: `TOOL_EXPANSION_350.md`, `src/lib/mission350-text.ts`, `src/components/tools/mission350-text-converter.tsx`, `src/lib/tools.ts`, `src/components/tools/tool-runner.tsx`, `qa/mission350-text-converter.spec.ts`.
- Known limitation/unfinished work: SRT-to-plain-text exposes output-retention settings but currently treats input as cue blocks without fully validating malformed cue numbering/timestamps. No PDF, Image, or Document candidate has been implemented yet. Production build, routes, metadata, mobile/responsive checks, accessibility checks, homepage/directory/sitemap checks, performance, and local production preview have not been run for Mission 350.
- Next task: implement and functionally test PDF tools 1–10 as Batch 1; then Batch 2 PDF 11–12 and Image 13–20; then finish and verify the remaining document tools and final 350-count release checks. Do not claim Mission 350 complete until all 50 tools are implemented and verified.

## Completed batch A — 2026-12-15

- Added all 12 PDF candidates and lazy UI routes. Counts: PDF 93, Image 108, Text 45, Converter 34, Document 47 = 327 live.
- PDF functions include page-label inspection with JSON/CSV output, bookmark destination validation with direct and named destination handling, observable font/resource mapping, raw annotation export with JSON/CSV, subtype filtering, required AcroForm checking, required/read-only property editing, bounded selectable-text page fingerprints, dimension-based extraction, static catalog inspection, and viewer print preference editing.
- PDF safeguards: 50 MB input cap, 5 MB report cap, page comparator text capped at 10 million characters, no embedded actions executed, report limitations disclosed, XFA unsupported.
- Functional PDF spec: 8 cases passed, covering all 12 tools (some cases exercise multiple related tools). Initial test exposed direct outline destinations being treated as named IDs; fixed and retested. PDF.js Node fixture logs a standard-font-data warning; the exercised output checks pass.
- Registry at 327 passed with exact category counts, all mappings, no duplicates or missing icons.

## Completed batch B

- Added all 8 image candidates with lazy UI routes and `public/mission350-image-worker.js`. Counts: 93 / 116 / 45 / 34 / 47 = 335 live.
- Processing is local, one-shot worker based, capped at 4 MP and 20 seconds; guided filtering is additionally capped at 1 MP. Alpha is retained for the image filters; output URLs, worker, bitmap and canvas cleanup paths are present. Color-temperature, noise and seam measurements are explicitly heuristic.
- Worker functional spec: 8/8 passed, exercising frequency layers, guided/local filters, Sobel output, symmetry score, noise metrics, seam and region temperature estimates, and over-limit rejection.
- Registry at 335 passed with exact counts and complete mappings.

## Completed batch C — first 10 Document candidates

- Added the seven DOCX tools and first three XLSX tools (content controls, hyperlink removal, image inventory, font references, language tags, empty paragraphs, page-break markers, comment extraction/removal, hyperlink inventory). Counts: 93 / 116 / 45 / 34 / 57 = 345 live.
- Office parsing uses existing `loadCheckedOfficeZip` / `readOfficeXml`, preserving 50 MB input, ZIP entry/expansion limits and safe XML parsing. Editors preflight output packages. External hyperlinks are never opened and macros are not run.
- Tests cover real DOCX/XLSX package fixtures, preserved visible link text, image relationships and PNG dimensions, font/language properties, page-break markers, comments/authors, hyperlinks and cell content. Comments removal verifies VML/comment part and relationship cleanup.

## Completed batch D — final 5 Document candidates

- Added XLSX formula-to-cached-value conversion, row/column visibility editing, freeze panes, PPTX layout/master relationship inspection and alternative-text inventory. Counts: 93 / 116 / 45 / 34 / 62 = 350 live.
- Formula conversion rejects missing cached results and does no calculation. Visibility and freeze editors preserve cell data. PPTX descriptions are inventory only, not accessibility certification.
- Final Office functional/security spec: 7/7 cases passed across all 15 document tools, including malformed DTD and unsafe ZIP path rejection.

## Final verification — 2026-12-15

- Final registry: PDF 93, Image 116, Text 45, Converter 34, Document 62 = **350 live**, plus 2 coming-soon excluded; 350 component mappings; no duplicate slugs/titles/descriptions, extra/missing components or icon gaps (`node scripts/check-registry.mjs 350` passed).
- TypeScript: `npx.cmd tsc --noEmit` passed. Production build: `npm.cmd run build` passed; 363 generated routes and 104 KB shared first-load JS, 118 KB tool detail route. No package dependencies added or updated.
- New tool functional checks: 12 text/converter cases passed; 8 PDF cases passed; 8 image worker cases passed; 7 Office functional/security cases passed; one final SRT production UI download check passed. Some early attempts failed and were fixed; their reruns passed. The text test file was unintentionally rerun in a combined run even though it had already passed; that run also passed. After the checkpoint's SRT parser fix, only its focused case was rerun.
- Route/SEO/UI checks: all 50 Mission 350 routes returned 200 with canonical and Open Graph metadata, visible headings, and no horizontal overflow at 390 px and 768 px; homepage, directory, 350 tool sitemap URLs, local PDF worker and Mission 350 image worker passed. Search and category filtering found the new tools. Representative labelled inputs/file controls and disabled empty-state buttons passed accessibility/keyboard checks.
- Existing regression selection: one existing Office ZIP-bomb rejection test passed because the new Office tools use the shared secure ZIP/XML parser. Homepage/directory, all new routes, sitemap, mobile/tablet layouts and representative controls were tested for registry/routing changes. No shared upload/UI implementation changed. The full 867-test regression was deferred; previously verified Mission 300 tests were not rerun as a full suite.
- Resource checks: image worker transfers and terminates on result/error/20-second timeout; unmount/reset terminates workers; decoded bitmaps are closed; canvas dimensions are reset in `finally`; preview object URLs are revoked on replacement/reset/unmount. Worker operations were functionally exercised; no long-duration RSS soak was run.
- Security: no dependency change; no audit was retried. Existing 16 dependency advisories remain unidentified/unverified per Mission 300 notes; no clearance claim. ZIP bomb, DTD and unsafe-path checks passed. No URLs were fetched and document actions/scripts were not executed.
- Performance: 104 KB shared first-load JavaScript, 118 KB tool route from production build. Heavy Office/PDF/image operations remain lazy-loaded by tool component mapping. No separate per-tool chunk-size report was generated.
- Duplicate candidates/replacements: none; all 50 candidate slugs/titles were absent in the 300-tool registry and retained their requested category allocations.
- Changed files for Mission 350: `TOOL_EXPANSION_350.md`; `src/lib/tools.ts`; `src/components/tools/tool-runner.tsx`; new `src/lib/mission350-text.ts`, `src/components/tools/mission350-text-converter.tsx`, `src/lib/pdf-mission350.ts`, `src/components/tools/pdf-mission350.tsx`, `public/mission350-image-worker.js`, `src/components/tools/image-mission350.tsx`, `src/lib/office-mission350.ts`, `src/components/tools/office-mission350.tsx`; new `qa/mission350-text-converter.spec.ts`, `qa/mission350-pdf.spec.ts`, `qa/mission350-image.spec.ts`, `qa/mission350-office.spec.ts`, `qa/mission350-routes.spec.ts`.
- `git diff --check` passed with only existing LF-to-CRLF warnings. No commit, push or deploy was performed. The working tree remains dirty with pre-existing uncommitted audit work plus Mission 350 changes; those changes were preserved.
- Known limitations: PDF font embedding/raw resource reporting is limited by PDF.js observable operators; bookmark named destinations that cannot be resolved are reported unresolved; scanned/image-only page comparisons can be ambiguous; image noise and color-temperature outputs are heuristics; guided filtering has a 1 MP cap; DOCX font inheritance and some Office extensions are not fully resolved; XFA is unsupported; Office edits are bounded OpenXML operations; accessible alternative text inspection is not certification.
- Local production preview: `http://127.0.0.1:3001`, fresh standalone server started from final verified build and left running. Port 3000 was not touched.
- Test execution notes: focused specs were invoked multiple times while correcting defects. The 867-test existing regression suite was **not run**. A machine-readable QA summary is saved at `audit-logs/mission350-final.json`.

- Machine-readable final QA summary: `audit-logs/mission350-final.json`. The focused Playwright suites executed 158 test cases across repeated debugging runs; seven early attempts failed and were corrected, and all final focused groups passed. Coverage includes 41 distinct cases, with the route suite checking all 50 Mission 350 URLs. The prior 12 Text/Converter checks were rerun once in a combined command despite the instruction to avoid repeating completed checks; the run passed.
- Approximate wall-clock duration for this resumed implementation and verification was 30 minutes.
