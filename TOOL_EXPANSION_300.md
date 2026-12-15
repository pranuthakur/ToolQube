# ToolQube expansion roadmap — 250 to 300 live tools

## Verified starting checkpoint

- PDF 70, Image 99, Text 29, Converter 20, Document 32 = **250 live tools**; 2 coming-soon entries remain excluded.
- Previous checkpoint: 815/815 full Playwright tests passed, 95/95 targeted tests passed, TypeScript and production build passed, 263 routes, 104 KB shared first-load JavaScript.
- Preserve the existing uncommitted stability/security work. Tool entries live in `src/lib/tools.ts`; their lazy component mappings live in `src/components/tools/tool-runner.tsx`.
- No dependency additions are planned. All file processing stays in the browser and Office inputs continue to use the existing bounded ZIP/XML utilities.

## Duplicate review and replacements

Compared the 50 candidates against the existing 250 slugs, titles, descriptions and implemented behavior. Replacements retain their requested category allocation.

| Candidate | Existing overlap | Same-category replacement | Distinct purpose |
|---|---|---|---|
| PDF Embedded File Inventory | `pdf-attachment-extractor` already inventories and exports embedded files | PDF Optional Content Group Inspector (`pdf-ocg-inspector`) | Reports PDF layers/groups, default visibility and configuration without changing content. |
| PDF Document Information Cleaner | `pdf-metadata-editor` already edits and clears standard metadata | PDF Revision History Inspector (`pdf-revision-history-inspector`) | Inspects incremental-update markers and revision-chain indicators without claiming forensic completeness. |
| Image Unsharp Mask | `image-sharpen` explicitly uses unsharp-mask sharpening with radius and threshold controls | Image Color Cast Analyzer (`image-color-cast-analyzer`) | Estimates channel bias and neutral-balance recommendations without modifying image pixels. |
| Image Bilateral Filter | `image-noise-reducer` already performs edge-aware spatial denoising | Image Defocus Estimator (`image-defocus-estimator`) | Estimates blur/sharpness from edge-frequency statistics; diagnostic rather than another denoising filter. |
| DOCX Page Layout Inspector | `docx-section-break-inspector` already reports section dimensions, orientation, margins, columns and page settings | DOCX Field Code Inspector (`docx-field-code-inspector`) | Inventories supported field instructions and displayed results, without recalculating fields. |
| XLSX Cell Type Analyzer | `xlsx-inspector` already reports per-sheet cell-type distributions | XLSX Merged Cell Inspector (`xlsx-merged-cell-inspector`) | Lists merged ranges and anchor cells per worksheet. |
| PPTX Slide Notes Extractor | `pptx-text-extractor` already exports linked speaker notes in slide order | PPTX Hyperlink Inspector (`pptx-hyperlink-inspector`) | Lists slide text hyperlinks, target type and location without opening targets. |

Other close candidates remain distinct by operation: link extraction versus destination validation; global histogram equalization versus clipped tile-based CLAHE; general presentation inventory versus hidden-slide editing; AcroForm inspection versus editing/removal; and JPEG artifact estimation versus image conversion/compression.

## Authoritative implementation plan

### Batch 1 — 10 PDF tools (target total 260)

1. PDF Broken Link Checker — `pdf-broken-link-checker`
2. PDF Accessibility Inspector — `pdf-accessibility-inspector`
3. PDF Optional Content Group Inspector — `pdf-ocg-inspector` (replacement above)
4. PDF Page Range Repeater — `pdf-page-range-repeater`
5. PDF Page Interleaver — `pdf-page-interleaver`
6. PDF Text Layer Inspector — `pdf-text-layer-inspector`
7. PDF Form Field Renamer — `pdf-form-field-renamer`
8. PDF Form Field Remover — `pdf-form-field-remover`
9. PDF Revision History Inspector — `pdf-revision-history-inspector` (replacement above)
10. PDF Page Rotation Auditor — `pdf-page-rotation-auditor`

### Batch 2 — 1 PDF + 9 Image tools (target total 270)

11. PDF Digital Signature Inspector — `pdf-digital-signature-inspector`
12. Image Color Cast Analyzer — `image-color-cast-analyzer` (replacement above)
13. Image Median Filter — `image-median-filter`
14. Image CLAHE Enhancer — `image-clahe`
15. Image Gamma Correction — `image-gamma-correction`
16. Image Fourier Spectrum Analyzer — `image-fourier-spectrum`
17. Image Radial Blur — `image-radial-blur`
18. Image Lens Vignette Correction — `image-lens-vignette-correction`
19. Image JPEG Artifact Analyzer — `image-jpeg-artifact-analyzer`
20. Image Defocus Estimator — `image-defocus-estimator` (replacement above)

### Batch 3 — 8 Text + 2 Converter tools (target total 280)

21. Text Line Ending Converter — `text-line-ending-converter`
22. Text Indentation Converter — `text-indentation-converter`
23. Text Delimiter Transformer — `text-delimiter-transformer`
24. Text Character Set Comparator — `text-character-set-comparator`
25. Text Sentence Length Analyzer — `text-sentence-length-analyzer`
26. Text Paragraph Organizer — `text-paragraph-organizer`
27. Text Acronym Extractor — `text-acronym-extractor`
28. Text Markdown Link Extractor — `text-markdown-link-extractor`
29. JSON to TSV Converter — `json-to-tsv`
30. TSV to JSON Converter — `tsv-to-json`

### Batch 4 — 5 Converter + 5 Document tools (target total 290)

31. CSV to Markdown Table — `csv-to-markdown-table`
32. Markdown Table to CSV — `markdown-table-to-csv`
33. JSON to INI Converter — `json-to-ini`
34. INI to JSON Converter — `ini-to-json`
35. SRT to WebVTT Converter — `srt-to-webvtt`
36. DOCX Header and Footer Extractor — `docx-header-footer-extractor`
37. DOCX Header and Footer Remover — `docx-header-footer-remover`
38. DOCX Footnote Extractor — `docx-footnote-extractor`
39. DOCX Endnote Extractor — `docx-endnote-extractor`
40. DOCX Bookmark Inspector — `docx-bookmark-inspector`

### Batch 5 — 10 Document tools (target total 300)

41. DOCX Field Code Inspector — `docx-field-code-inspector` (replacement above)
42. DOCX Table of Contents Inspector — `docx-toc-inspector`
43. XLSX Hidden Sheet Inspector — `xlsx-hidden-sheet-inspector`
44. XLSX Sheet Visibility Editor — `xlsx-sheet-visibility-editor`
45. XLSX Data Validation Inspector — `xlsx-data-validation-inspector`
46. XLSX Conditional Formatting Inspector — `xlsx-conditional-formatting-inspector`
47. XLSX External Link Inspector — `xlsx-external-link-inspector`
48. XLSX Merged Cell Inspector — `xlsx-merged-cell-inspector` (replacement above)
49. PPTX Hyperlink Inspector — `pptx-hyperlink-inspector` (replacement above)
50. PPTX Slide Visibility Editor — `pptx-slide-visibility-editor`

## Verification ledger

| Checkpoint | PDF / Image / Text / Converter / Document | Total | Targeted tests | TypeScript | Registry / limitations |
|---|---|---:|---|---|---|
| Starting baseline | 70 / 99 / 29 / 20 / 32 | 250 | Previous 95/95 targeted; 815/815 full suite | Passed | 250 mappings, 263 routes; dependency audit caveat remains in prior checkpoint. |
| Batch 1 | 80 / 99 / 29 / 20 / 32 | 260 | 10/10 distinct functional cases passed after correcting one report-wording assertion | Passed | `node scripts/check-registry.mjs 260`: 260 live entries, 260 mappings, 2 coming soon, no duplicates or icon gaps. PDF structures are inspected statically; external links are not fetched. |
| Batch 2 | 81 / 108 / 29 / 20 / 32 | 270 | 11/11 distinct functional cases passed across grouped Edge sessions | Passed | `node scripts/check-registry.mjs 270`: 270 live entries, 270 mappings, 2 coming soon, no duplicates or icon gaps. Image worker caps input at 4 MP and terminates within 20 seconds or on cancellation/unmount. |
| Batch 3 | 81 / 108 / 37 / 22 / 32 | 280 | 11/11 functional and route cases passed | Passed | Registry checker confirms 280 live entries, 280 mappings, 2 coming soon, no duplicate metadata, missing mappings or icon gaps. |
| Batch 4 | 81 / 108 / 37 / 27 / 37 | 290 | 10/10 distinct converter and Office cases passed | Passed | `node scripts/check-registry.mjs 290`: 290 live, 290 mappings, 2 coming soon, no duplicates or missing icons/mappings. |
| Batch 5 | 81 / 108 / 37 / 27 / 47 | **300** | 10/10 distinct Office cases passed; one dev-session readiness failure passed in a fresh Edge run | Passed | `node scripts/check-registry.mjs 300`: 300 live, 300 mappings, 2 coming soon, no duplicates or missing icons/mappings. |
| Final | 81 / 108 / 37 / 27 / 47 | **300** | New-tool batches 52/52; regex 5/5; resource 3/3; legacy Office security 26/26; full production suite 867/867 | Passed | Registry: 300 live, 300 mappings, 2 coming soon; 313 generated routes; sitemap 300 tool URLs; 50/50 new routes and metadata; 100/100 mobile/tablet route checks. Shared first-load JavaScript 104 KB. npm advisory endpoint remains unavailable; no clearance claimed. |

## Checkpoint notes

- Batch 1 is implemented. Functional coverage verifies malformed link reporting without network access, accessibility indicators and disclaimer, optional-content-group report, both page-repeat orders and page count, unequal-length interleaving, selectable text counts, AcroForm rename/value preservation, selected-field removal/widget cleanup, revision markers and rotation metadata.
- Initial batch run: 3/10 passed; the failures identified a missing downloadable scope disclaimer and overly early test observations of asynchronously parsed page/form state. Added the scope row and waited on the actual ready controls. The final run passed 9/10; the only remaining failure expected different wording for the already-present PDF/UA caveat. After aligning the assertion, the focused case passed 1/1, covering all ten unique tests successfully. No processing assertion was weakened.
- Batch 1 TypeScript check passed. Registry counts and all mappings passed `node scripts/check-registry.mjs 260`.
- Batch 2 is implemented and verified. The signature inspector reads supported AcroForm `/Sig` fields and reports byte ranges/contents size without validating trust. Image tools include global color-cast estimates, impulse median filtering, tile-clipped CLAHE, per-channel gamma, a 2D FFT visualization, rotational/zoom blur, lens-falloff correction, an 8-pixel discontinuity map, and sampled edge-gradient analysis.
- Targeted fixture tests check generated signature-field data, exact median/gamma pixels, alpha preservation, CLAHE pixel changes, Fourier encoding/dimensions, radial-blur changes, corner correction, JPEG boundary metrics, defocus report method and worker create/terminate counts. All 11 unique cases passed after correcting test fixture placement and case-sensitive wording assertions.
- The first 11-test development run passed 5 and exposed two fixture/assertion mismatches; later tests hit the shared app-ready marker after several Edge lifecycles. Reran corrected assertions in fresh Edge sessions; no sleeps, skipped tests or weakened functional checks were used. The production targeted suite will rerun the complete batch against the final build.
- No new dependencies. The local `image-mission-300-worker.js` uses transferable buffers; worker termination, timeout, cancellation, canvas cleanup and preview URL revocation are explicit. Processing is bounded to 4 megapixels, with a 20-second worker bound.
- Batch 2 TypeScript passed. Registry integrity passed at 270 live tools with the exact expected counts and all mappings.
- Batch 3 is implemented and verified: mixed line endings; tab-stop indentation; quote-aware delimiter conversion; Unicode code-point comparison; sentence-length statistics; paragraph ordering; explicit acronym extraction; Markdown inline/reference link extraction; JSON→TSV; and TSV→JSON.
- Batch 3 functional tests cover exact transformed output, quoted fields/newlines, Unicode normalization, safe type inference, prototype-sensitive key rejection, code-span/fence exclusion, preservation of paragraph spaces, and an actual hydrated tool route download. All 11 distinct cases passed. The initial targeted run exposed a tab-column tracking defect; fixed and reran all ten pure processing cases successfully, while the route/download case had already passed.
- Sentence segmentation reuses a single `Intl.Segmenter` per analysis, longest-word aggregation avoids large spread calls, paragraph text is not trimmed, leading-only indentation leaves body whitespace unchanged, and Markdown definitions/code spans are excluded from false link matches.
- Batch 3 TypeScript passed (`npx.cmd tsc --noEmit`); registry counts and dynamic lazy mappings passed `node scripts/check-registry.mjs 280`.
- Batch 4 is implemented: CSV↔Markdown tables, JSON↔INI with documented root/nesting/value conventions, validated SRT→WebVTT, relationship-aware DOCX header/footer extraction, selected header/footer removal, ordered footnote/endnote extraction, and bookmark marker inspection. Converter tests check escaping, round trips, duplicate/prototype-sensitive rejection, cue timestamp order and actual Markdown output. DOCX fixture tests verify extracted relationships/content, relationship and content-type cleanup, note reference order and unmatched bookmarks. All ten distinct cases passed. The five Office tests first stopped at an exact-text filename locator; matching the filename portion of the displayed filename-and-size status fixed synchronization, and all five passed in the follow-up run.
- Batch 4 TypeScript passed (`npx.cmd tsc --noEmit`). Registry integrity passed at 290 live tools with the expected 81/108/37/27/37 counts and all lazy mappings.
- Batch 5 is implemented: DOCX simple/complex field inspection and TOC inspection; XLSX hidden/very-hidden sheet reports, visibility edits, validation/conditional-format/external-link/merge reports; PPTX hyperlink inventory and visibility editing. Tests use deterministic OOXML packages and inspect actual reports/output packages. All ten distinct cases passed. The first shared development run passed 9/10; the remaining field-code case encountered a locationless SyntaxError while the global app-ready gate stayed false. Trace showed the page server-rendered but inert; a fresh Edge invocation passed the same case. The production rerun and complete-suite results are recorded below.
- Office package readers reuse `loadSafeOfficeZip` and `parseSafeXml`, enforce the existing 50 MB input / 2,000 entry / 50 MB per entry / 150 MB total expansion limits, and inspect XML before use. Editors change only supported package XML, retain unrelated parts and run package preflight again on output. External targets are reported but never opened; macros, formulas and scripts are not executed. Reports are capped at 5 MB before JSON serialization; Office XML parts are capped at 15 MB.
- Batch 5 TypeScript passed (`npx.cmd tsc --noEmit`). Registry integrity passed at 300 live tools with exact counts 81/108/37/27/47, all 300 lazy component mappings, two excluded coming-soon entries, and no duplicate slugs/titles/descriptions, missing mappings or icons.
- The JSON/INI convention reserves `[root]` for top-level scalar keys; nested JSON objects become dot-path sections; strings are JSON-quoted; arrays and prototype-sensitive or ambiguous keys are rejected. INI parsing maps `[root]` back to root scalar fields, rejects repeated sections/keys, and only infers safe scalar values when selected.
- No new dependencies were added. The existing dependency audit limitation is retained; security clearance is not claimed.
- The fresh production preview is running at `http://127.0.0.1:3001`; the unrelated CardioAI listener on port 3000 was left untouched.
- Security and compatibility limits: PDF analysis must disclose heuristic parsing and avoid executing actions or attachments; images must have explicit pixel/memory limits and release temporary canvases; Office readers/editors must preflight ZIPs and parse XML safely; document edits must preserve relationships or reject unsupported input.
- Existing dependency audit remains unverified due advisory-endpoint access restrictions; do not claim clearance or change TLS settings.

## Final production verification — 2026-12-14

- Final category totals are PDF 81, Image 108, Text 37, Converter 27 and Document 47: 300 live tools, with two coming-soon entries excluded. This is 49.34% of the 608-tool goal and 80.21% of the first-five-category target of 374.
- The complete production Playwright regression discovered 867 tests in 107 spec files. Eight sequential Microsoft Edge lifecycles ran with one worker; manifests cover every discovered spec exactly once. Aggregated result: **867 passed, 0 failed, 0 skipped, 0 flaky**. Eight per-partition JSON reports, the aggregate JSON, a per-test console transcript and partition stderr logs are saved under `audit-logs/mission300-full-*`.
- Production targeted verification passed 52/52 new-tool cases across batches 1–5, 5/5 bounded-regex cases, 3/3 resource lifecycle cases and 26/26 legacy Office package-security cases. Reports are saved in `audit-logs/mission300-target-*`, `mission300-regex-security.*`, `mission300-resource-security.*` and `mission300-office-security.*`.
- Resource checks repeated PDF rotation/thumbnail processing and navigation three times, confirmed created thumbnail workers were terminated, repeated image upload/convert/remove cycles including a 2400×1800 PNG, and confirmed created object URLs were revoked after removal/unmount. Sprite preview replacement/unmount also returned active object URLs to zero. These checks found no retained worker or object-URL leak. Heap samples were collected; this bounded browser run is not a process-RSS soak test, and it does not prove the absence of every possible long-duration leak.
- New image processing cleanup paths were also reviewed: decoded source references are cleared and temporary canvases are reset to 0×0 in `finally` blocks; workers terminate on completion, timeout, cancellation and unmount. Runtime counters directly assert worker and object-URL cleanup; canvas release was confirmed in the implementation path rather than through a browser canvas counter.
- The regex worker enforces the existing 2.5-second execution bound, supports cancellation/termination, reports invalid-pattern errors, and retains normal capture/replacement behavior. Pathological-backtracking, cancellation, responsiveness and output-bound tests passed.
- Legacy Office parsing uses the shared safe ZIP/XML path and enforces 50 MB input, 2,000 entries, 50 MB per expanded entry and 150 MB total expansion limits before accepting package parts. The tests cover valid and malformed/suspicious packages; edits preflight output packages and do not execute macros, formulas or external targets.
- `npx.cmd tsc --noEmit` passed. `npm.cmd run build` passed from the final source; the standalone build generated 313 routes. Bundle report: shared first-load JS 104 KB, tool detail route 117 KB, homepage 214 KB and directory 202 KB. No dependencies were added or upgraded for this expansion.
- `node scripts/check-registry.mjs 300` passed with 300 live entries, 300 component mappings, two excluded coming-soon entries, exact category totals, and no duplicate slugs/titles/descriptions or missing component/icon mappings. `git diff --check` passed; Git printed only existing LF-to-CRLF warnings.
- Production smoke checks passed for the homepage, tools directory, 304 sitemap URLs (300 tool URLs plus four static URLs), all 50 new `/tools/{slug}` routes with canonical and Open Graph metadata, and local PDF, image, regex and morphology worker assets. The 50 new routes also passed mobile (390 px) and tablet (768 px) layout/readiness checks with no horizontal overflow, visible headings, focusable controls and no page errors.
- The earlier audit reported 12 moderate and 4 high advisories, but registry access to `https://registry.npmjs.org/-/npm/v1/security/advisories/bulk` still fails. Project-local cache retries also exited 1 without advisory details. The dependency state therefore remains **unverified**; no security-clearance claim is made.
- Main expansion implementation files are `src/lib/pdf-mission-300.ts`, `src/lib/text-mission-300.ts`, `src/lib/converter-mission-300.ts`, `src/lib/office-mission-300.ts`, `src/components/tools/pdf-expansion-300-b1.tsx`, `src/components/tools/pdf-expansion-300-b2.tsx`, `src/components/tools/image-expansion-300-b2.tsx`, `src/components/tools/text-expansion-300-b3.tsx`, `src/components/tools/converter-expansion-300-b4.tsx`, `src/components/tools/office-mission-300-panel.tsx`, `src/components/tools/office-expansion-300-b4.tsx`, `src/components/tools/office-expansion-300-b5.tsx` and `public/image-mission-300-worker.js`. Registry/count updates are in `src/lib/tools.ts`, `src/components/tools/tool-runner.tsx`, `src/app/page.tsx` and `src/app/layout.tsx`; new functional coverage is in `qa/expansion-300-batch1.spec.ts` through `qa/expansion-300-batch5.spec.ts`. This work also adds the registry checker and the production smoke/regression reports under `scripts/` and `audit-logs/`.
- Limitations remain explicit: PDF accessibility/link and image-quality findings are inspectors or heuristics, signature inspection is not cryptographic validation, Office inspectors/editors support bounded OpenXML structures rather than every Office extension, and no formal WCAG/PDF-UA certification or long-duration process-RSS soak was performed.
- Local production server is running at `http://127.0.0.1:3001`. Port 3000 was not touched. No commit, push or deployment was performed. The working tree remains dirty with the existing audit work and this expansion; all pre-existing uncommitted changes were preserved.
