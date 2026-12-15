# ToolQube Mission 374 — first five categories complete

## Baseline and preservation

- Starting registry verified with `node scripts/check-registry.mjs 350`: PDF 93, Image 116, Text 45, Converter 34, Document 62 = 350 live tools; 2 coming-soon entries are excluded.
- Mission 350 left an uncommitted worktree. Those changes and the existing preview on port 3001 are preserved. The 867-test suite was not rerun after Mission 350 and is mandatory for this mission's final production verification.
- No dependencies are planned. All file work remains local. Office document tools use the existing `loadCheckedOfficeZip` / `readOfficeXml` safeguards and preserve unrelated package parts.

## Candidate comparison and replacements

All 24 requested candidates were compared with the 350-entry registry and prior Mission 350 implementations.

| Requested candidate | Decision | Reason |
|---|---|---|
| Text Slug Generator | Replaced with **Text Bracket Pair Validator** (`text-bracket-pair-validator`) | Existing URL Slug Generator already supports batch input, separators, casing-related accent behavior and length limits. The replacement checks bounded text for balanced `()`, `[]`, `{}` and quote pairs, without claiming to parse programming languages. |
| Text Reading Time Calculator | Replaced with **Text Markdown Reference Validator** (`text-markdown-reference-validator`) | Existing Word Counter already reports word/character/sentence/paragraph counts plus reading and speaking estimates. The replacement validates reference-style Markdown link definitions, missing references and unused definitions without opening destinations. |
| JSON to NDJSON File Converter | Replaced with **CSV to SQL INSERT Converter** (`csv-to-sql-insert`) | Existing JSON Array to JSON Lines Converter performs the same array-to-NDJSON transformation. The replacement generates non-executable SQL text, validates identifiers and quotes literal values. |
| All other requested candidates | Retained | The read/write and format boundaries are distinct: named destinations include entries not referenced by bookmarks; link editing changes existing annotations while Add Links creates annotations; viewer navigation preferences are separate from print preferences; gradient alpha masks differ from color overlays; and slide-dimension editing differs from inspection. Remaining PDF, image, text, converter and Office candidates were not found as substantially overlapping tools in the registry. |

Final allocation remains PDF 5, Image 3, Text 4, Converter 5, Document 7 (24 total).

## Implementation plan

### Batch 1 — target 358

- PDF: PDF Named Destination Inspector; PDF Link Destination Editor; PDF Viewer Preferences Editor; PDF Form Field Value Comparator; PDF Page Content Fingerprint Exporter.
- Image: Image Gradient Mask Generator; Image Alpha Premultiplication Converter; Image Alignment Tool.

### Batch 2 — target 367

- Text: Text Word Wrap Formatter; Text Bracket Pair Validator (replacement); Text Duplicate Paragraph Finder; Text Markdown Reference Validator (replacement).
- Converter: CMYK to RGB Converter; Fraction to Decimal Converter; Roman Numeral Converter; CSV to SQL INSERT Converter (replacement); XML to YAML Converter.

### Batch 3 — target 374

- Document: DOCX Tracked Changes Acceptor; DOCX Tracked Changes Rejector; DOCX List Numbering Inspector; XLSX Cell Format Inspector; XLSX Workbook Protection Inspector; PPTX Slide Dimensions Editor; PPTX Theme Inspector.

## Verification checkpoints

| Checkpoint | PDF / Image / Text / Converter / Document | Total | Functional tests | TypeScript | Registry |
|---|---:|---:|---|---|---|
| Starting baseline | 93 / 116 / 45 / 34 / 62 | 350 | Mission 350 historical checks only | Historical pass | Pass |
| Batch 1 | 98 / 119 / 45 / 34 / 62 | 358 | 9 passed in final focused run | Pass | Pass |
| Batch 2 | 98 / 119 / 49 / 39 / 62 | 367 | 9 passed in final focused run | Pass | Pass |
| Batch 3 | 98 / 119 / 49 / 39 / 69 | 374 | 6 passed in final focused run | Pass | Pass |
| Final production verification | 98 / 119 / 49 / 39 / 69 | 374 | 24/24 new-tool checks; full suite 935 identities passed after affected-file rerun | Pass | Pass |

## Implementation checkpoint

- All 24 allocated tools are implemented and registered. The three same-category replacements listed above are the only candidate changes.
- Batch 1: PDF and image processing modules plus the local `mission374-image-worker.js` asset. Image alignment is translation-only and limited to 4 megapixels total across both images.
- Batch 2: bounded local text/converter functions, including safe CSV-to-SQL text generation and XML-to-YAML mapping. Selected duplicate-paragraph cleanup removes only chosen groups and preserves untouched paragraph separators.
- Batch 3: DOCX tracked-change accept/reject and numbering inspection, XLSX formatting/protection reports, PPTX size inspection/editing and theme inspection. Office packages use the existing checked ZIP/XML utilities and edited DOCX/PPTX packages are revalidated.
- The final focused functional run covered 24 tests: 24 passed, 0 failed. Earlier implementation iterations exposed defects in PDF destination resolution/fingerprint determinism, XML parsing/test DOM support, fraction reporting and package inspection; these were corrected and are covered by the final passing cases.
- `npx tsc --noEmit` and `node scripts/check-registry.mjs 374` passed after implementation. The fresh production build and complete production regression are now complete; see final verification below.
- Added `qa/mission374-production.spec.ts` for all-live-route metadata checks, all 24 responsive checks, search/filter/sitemap/local-worker checks, and representative labelled/keyboard controls. It is included in final regression discovery.

## Changed files and affected functionality

Mission 374 added:

- PDF: `src/lib/pdf-mission374.ts`, `src/components/tools/pdf-mission374.tsx`.
- Image: `public/mission374-image-worker.js`, `src/components/tools/image-mission374.tsx`.
- Text and converters: `src/lib/mission374-text-converter.ts`, `src/components/tools/mission374-text.tsx`, `src/components/tools/mission374-converters.tsx`.
- Office: `src/lib/office-mission374.ts`, `src/components/tools/office-mission374.tsx`.
- Functional and production QA: `qa/mission374-pdf.spec.ts`, `qa/mission374-image.spec.ts`, `qa/mission374-text-converter.spec.ts`, `qa/mission374-office.spec.ts`, `qa/mission374-production.spec.ts`.
- Registry verification and reports: `scripts/check-registry.mjs`, this log, and the Mission 374 artifacts under `audit-logs/`.

Mission 374 updated `src/lib/tools.ts` and `src/components/tools/tool-runner.tsx` to register all 24 slugs and lazy component mappings. `qa/fix6b.spec.ts` now waits for the app/tool/upload readiness markers before WEBP upload assertions and waits for selected files and an enabled conversion action instead of a fixed delay. The test assertions and expected output page counts were retained. `package.json` and `package-lock.json` reflect removal of the unused direct Zod dependency; no dependency was added. The existing `smol-toml` entry and all earlier uncommitted Mission 350 changes were preserved.

Affected existing functionality is limited to registry routing and the shared PDF/image/Office processing libraries used by the new tools. No shared upload component, global regex worker, or global security limit was changed during Mission 374. Relevant existing tests were covered by the complete suite; the only first-run failures were the two WEBP tests in `qa/fix6b.spec.ts`, which did not wait for upload handlers to become ready.

## Known compatibility limits

- PDF fingerprints hash exact encoded `/Contents` stream bytes, stream dictionaries and page width/height/rotation. Referenced resources, annotations and metadata are excluded; hashes are not forensic evidence or a visual-equivalence guarantee.
- PDF named destinations, link annotations, viewer preferences and AcroForms are supported only where represented by structures exposed by the existing PDF libraries; XFA is unsupported and PDF actions are never executed.
- Image alignment is translation-only and bounded; rotation, scale, perspective and deformable registration are unsupported. Browser canvas decoding returns straight-alpha pixels; raw pixel exports must identify representation explicitly.
- Word bracket checks are delimiter heuristics, not language parsers. Markdown reference checks do not fetch or verify link targets.
- RGB/CMYK math is not ICC-profile-managed. Fraction decimal expansions are bounded. XML-to-YAML uses a documented element/attribute mapping and has mixed-content limits.
- DOCX revision tools will reject revision structures outside the explicitly supported insertion/deletion set. Spreadsheet and presentation inspectors report supported package structures only. Password-protected/encrypted Office packages are rejected; no password guessing is attempted.

## Test and audit log

- Final discovery found 935 Playwright tests in 117 spec files. The complete suite ran against the fresh production build using Microsoft Edge and one worker. First run: 933 passed, 2 failed, 0 skipped, 57m 34.8s. Both failures were in existing WEBP tests where uploads ran before `data-upload-ready="true"`; the first snapshot showed no selected files and a disabled button, and the second had no rejection toast because the upload handlers were not ready.
- The test setup was corrected to call `gotoTool`, wait for the upload readiness marker, and assert the accepted image names and enabled conversion button. The entire affected `qa/fix6b.spec.ts` file then passed 22/22 in 1m 26.1s. The two first-run failures both passed on rerun. Merging the later statuses by test identity gives final unique coverage of 935/935 passed, 0 unresolved, 0 skipped. Assertions were not removed or weakened; no application processing defect was found.
- New-tool functional tests: 24/24 passed in the final focused run (PDF 5, image 3, text 4, converter 5, Office 7). Batch checkpoints were PDF/image 9/9, text/converter 9/9 and Office 6/6. The separate production acceptance spec passed 4/4 and is also included in the 935-test full suite.
- Final recorded Playwright executions: 1,009 (935 full-suite first-run executions + 22 affected-file reruns + 24 focused new-tool runs + 4 standalone production acceptance checks + 24 batch checkpoint runs). This count includes repeated test identities. Earlier interactive debugging runs are not folded into this recorded verification total. Full-suite and rerun machine-readable reports, console logs, and the merged identity summary are in `audit-logs/mission374-*`.
- `npx tsc --noEmit`: passed. `npm run build`: passed on Next.js 15.5.29; the fresh build generated 387 static pages, including all 374 live tool routes. The shared first-load JavaScript remains 104 KB; the tool route JavaScript is 119 KB. No lint script is configured in `package.json`.
- `node scripts/check-registry.mjs 374`: passed; PDF 98, Image 119, Text 49, Converter 39, Document 69, total 374 live, 2 coming soon excluded, 374 component mappings, no duplicate metadata, missing mappings or icons. `git diff --check`: passed (only existing LF/CRLF normalization warnings).
- Production acceptance checks passed: metadata/canonical and Open Graph responses for all 374 tool routes; all 24 new routes at responsive widths; homepage, directory, search, category filters, sitemap (374 live tool URLs), local worker/static assets, and representative labelled controls and keyboard interactions. Full route smoke and the complete existing responsive overflow sweeps also passed. The pre-existing accessibility scan still identifies one unlabeled file input on `/tools/split-pdf`; the new Mission 374 controls passed their representative label and keyboard checks.
- Security and resource checks in the complete suite passed. Bounded repeat-processing checks: 3 PDFs processed sequentially; worker lifecycle 1 created / 1 terminated / 0 active; image object URLs 8 created / 8 revoked / 0 active; repeated image processing also ended with 0 active URLs. Recorded timings included 6-page PDF split 703 ms, 30-page thumbnails 1,137 ms, 3-file merge 340 ms, PDF-to-JPG for 6 pages 1,268 ms, and 3-image-to-PDF 711 ms. These are bounded checks, not a long-duration memory soak.
- Official npm registry audit ran with TLS verification and a project-local cache. Full tree: 15 findings (12 moderate, 3 high); production subset: 3 (1 moderate, 2 high). `xlsx@0.18.5` is a direct production dependency imported by `src/lib/office-xlsx.ts`; the application passes uploaded workbooks to `XLSX.read`, so the reported SheetJS prototype-pollution and ReDoS issues are potentially reachable ([prototype-pollution advisory](https://github.com/advisories/GHSA-4r6h-8v6p-xvw6), [ReDoS advisory](https://github.com/advisories/GHSA-5pgg-2g8v-p4x9)). GitHub's reviewed advisories say the npm package has no patched version available from npm and point to SheetJS-hosted releases; replacing the source or library needs a separately validated migration. The other two production findings are PostCSS under direct dependency Next 15.5.29; code-path reachability was not established, so treat them as potentially reachable ([PostCSS advisory](https://github.com/advisories/GHSA-r28c-9q8g-f849)). npm offered Next 16.5.1, a major upgrade, for that dependency chain; it was not applied. The remaining high finding is `tar@7.5.24` in the electron-builder/node-gyp development toolchain, excluded by `npm audit --omit=dev`; 12 moderate findings are mostly in that build toolchain. A non-forced `npm audit fix --dry-run` proposed seven electron-builder patch updates but left the same 15 findings, so no such updates were applied. One unused direct `zod` dependency was removed; no other dependency remediation or major upgrade was made. Advisories remain unresolved; security clearance is not claimed. Audit JSON and error logs are under `audit-logs/`.
- Fresh production server is responding at `http://127.0.0.1:3001` (HTTP 200; ToolQube title). The previous unrelated service on port 3000 was not terminated. The standalone server remains running after the required `.next/static` and `public` asset copies.
- The recorded complete-suite duration was 57m 34.8s; the affected-file rerun took 1m 26.1s; final focused tool tests took 4.4s; the separate production acceptance run took 41.3s. The aggregate of those measured runs is 59m 46.5s, excluding the batch checkpoint runs and implementation time. Total implementation wall time was not captured across the resumed checkpoint.
- First-five-category completion is 374/374 (100%). Overall progress is 374/608 (61.51%), with 234 tools remaining. Coming-soon entries remain excluded.
- The working tree remains uncommitted and includes the pre-existing Mission 200/250/300/350 changes. Mission 374 did not commit, push or deploy. The local preview is kept running. Remaining limitations: documented format/parser support constraints above, two unresolved production advisories (including potentially reachable SheetJS findings), one unresolved development high advisory plus moderate build-tool findings, no long-duration memory soak, and no lint command configured.

## Vercel deployment preparation follow-up — 2026-12-15

This follow-up supersedes the historical deployment/security state above only for the checks listed here; it does not alter the recorded Mission 374 implementation results.

- Git inspection: branch `main`, `origin` is `https://github.com/pranuthakur/ToolQube.git`, HEAD was `2dd6be9`. The worktree was already dirty with Mission 200–374 work. No existing edits were discarded and no commit, push, or deployment was made.
- Vercel build mode: `next.config.ts` now selects standard Next output when `VERCEL=1`, retaining standalone output for local/Electron builds. `VERCEL=1 npm run build` passed on Next 15.5.29, generated 387 static pages including 374 tool routes, and emitted no `.next/standalone/server.js`. The build took about 50 seconds; shared first-load JS was 104 KB and tool route JS 119 KB. It logged seven non-fatal PDF.js “use the legacy build” warnings during static generation. Vercel's Next.js deployment path is zero-configuration and uses the package build command by default ([Vercel Next.js guide](https://vercel.com/docs/frameworks/full-stack/nextjs), [Vercel build configuration](https://vercel.com/docs/builds/configure-a-build)).
- The local preview serves that production build at `http://127.0.0.1:3001` (HTTP 200, listener PID 3636). Port 3000 was not stopped. Homepage, tools directory, sitemap, PDF.js, regex, morphology, Mission 300/350/374 image workers, Tesseract worker/core and English OCR model all returned HTTP 200. The sitemap contains 374 live tool URLs. Public assets total 57,173,156 bytes; the largest is the required OCR model at 10,923,060 bytes.
- Split PDF's file input now has the accessible name “Select a PDF to split”. The focused accessibility assertion and an actual Split PDF range extraction both passed against the production build.
- XLSX remediation: replaced `xlsx@0.18.5` with the locally vendored official SheetJS `xlsx@0.20.3` archive at `vendor/xlsx-0.20.3.tgz`; the lockfile stores its integrity hash, and the archive is intentionally not ignored. Its bundled changelog records the prototype-pollution fix and the slow-regex/ReDoS fix. The API compatibility check covered existing workbook operations below. `npm audit` has no row for this local file dependency, so the release version/changelog and functional tests were checked directly; this is not registry-audit evidence. No major dependency upgrade or TLS override was used.
- Fresh npm audits were saved in ignored `audit-logs/`: full tree 14 findings (12 moderate, 2 high), production 2 (1 moderate, 1 high). The XLSX advisory entry no longer appears. Remaining production findings are `next` (moderate) and nested `postcss` (high, Next's `postcss@8.4.31`); npm reports Next 16.5.1 as the available fix, which is a major upgrade, and it was not applied. The root PostCSS 8.5.34 does not replace Next's nested copy. The remaining high development advisory is `tar`; 11 other moderate findings are in the Electron build dependency tree. These are unresolved; production security clearance is not claimed. PostCSS advisories: [GHSA-r28c-9q8g-f849](https://github.com/advisories/GHSA-r28c-9q8g-f849), [GHSA-fxqj-rqcc-2cmp](https://github.com/advisories/GHSA-fxqj-rqcc-2cmp).
- The 56-test focused run passed across Mission 250/300/350/374 Office suites and PDF-to-Excel. The 2-test Split PDF run also passed (58 browser tests total). These groups were selected because the XLSX package changed and the Split PDF upload input changed. The full historical 935-test suite was not rerun. `npx tsc --noEmit`, `node scripts/check-registry.mjs 374`, `git diff --check`, and the Vercel-mode production build passed. Registry: PDF 98, Image 119, Text 49, Converter 39, Document 69; 374 live, 2 coming soon; 374 mappings and no duplicate/missing registry entries. No lint script is configured.
- `.gitignore` now covers Vercel state, Electron output, npm/cache artifacts, audit/QA output, local credentials and environment files. Credential/key filename and high-confidence pattern scans found no exposed secrets. The only files above 10 MB found were the necessary 10.9 MB OCR model and the 2.4 MB vendored XLSX package; neither is an accidental artifact. Ignore rules were checked, including confirming the vendor archive remains trackable.
- Deployment status: the code has a passing Vercel-mode build and local production smoke checks, but the unresolved high production PostCSS advisory and moderate Next advisory remain a security sign-off blocker. Domain association is also not verified; existing metadata retains the compatibility domain `pdfnova.app`. No deployment has been attempted.
