# ToolQube — SEO Phase 3: Category Landing Pages

Scope: 11 dedicated, indexable, server-rendered category landing pages plus the
internal-linking, sitemap, structured-data and validation work that supports them.
No new tools, no tool URL changes, no redesign. All Phase 2 fixes preserved.
Baseline: 550 live tools, 11 categories, 2 coming soon, 554 sitemap URLs,
562 static pages (commit `1ce9d90` + uncommitted Phase 2 changes).

## Routes

`src/app/categories/[slug]/page.tsx` — shared dynamic route with
`generateStaticParams` over the 11 live registry sections and
`generateMetadata` per category. Unknown slugs (`/categories/bogus`,
`/categories/data`, `/categories/PDF`, nested paths) return a real HTTP 404.

| Route | Live tools |
|---|---|
| /categories/pdf | 98 |
| /categories/image | 119 |
| /categories/document | 69 |
| /categories/converter | 44 |
| /categories/text | 49 |
| /categories/developer | 48 |
| /categories/audio | 29 |
| /categories/video | 32 |
| /categories/calculator | 28 |
| /categories/utility | 20 |
| /categories/color | 14 |

## Page composition (all server-rendered)

1. **Breadcrumbs** — Home › Tools › {Category}, via the shared `Breadcrumbs`
   component (visible trail + BreadcrumbList JSON-LD).
2. **Hero** — category icon + accent token, `{Section} · N tools` label,
   H1 (`Free Online {X} Tools`), intro paragraph with privacy note.
3. **Tool discovery** — `src/components/category-browser.tsx` (client
   component, SSR'd): category-scoped search, subcategory filter pills with
   counts, live result count, and the existing `ToolCard` grid. Every live
   tool in the category renders as a crawlable `href="/tools/{slug}"` link.
   No tool-processing modules are loaded.
4. **Overview** — registry-accurate "what this category offers" copy,
   common use cases, supported formats, and an honest limitations note.
5. **FAQ** — 4–5 category-specific Q&As in native `<details>` elements
   (accessible, keyboard-operable, content present in SSR HTML).
6. **Category navigation** — links to `/tools` and the filtered directory
   `/tools?cat={section}`.

## Metadata

Per-category unique title (layout template adds `· ToolQube`), description,
absolute self-referencing canonical, full OG (title/description/url/site_name/
type/image) and Twitter card tags. Counts in descriptions are derived from
the `TOOLS` registry at build time. Example:

- `/categories/pdf` → title `Free Online PDF Tools · ToolQube`,
  description `98 free online PDF tools: merge, split, compress, convert,
  sign, redact, OCR and inspect PDFs — private, in-browser processing, no uploads.`

## Structured data

Three JSON-LD blocks per category page (all `<`-escaped):

- `BreadcrumbList` (via `Breadcrumbs`) — Home › Tools › Category.
- `CollectionPage` — name, description, canonical URL, `isPartOf` WebSite.
- `ItemList` — `numberOfItems` = live count; `itemListElement` positions map
  1:1 to the visible tool cards with actual titles and absolute
  `https://tool-qube.vercel.app/tools/{slug}` URLs. Coming-soon tools excluded.

## Internal linking changes

- Homepage category cards: `/tools?cat={section}` → `/categories/{section}`
  (`src/components/home-page.tsx`).
- Tool-page breadcrumbs: category crumb `/tools?cat={section}` →
  `/categories/{section}`; BreadcrumbList JSON-LD updated automatically
  (`src/app/tools/[slug]/page.tsx`).
- `/tools` directory: when a section filter is active, the result line now
  links to the category overview page (`src/app/tools/page.tsx`).
- Category pages link back to `/tools` and `/tools?cat={section}`.
- `?cat=` URLs, filters, search and Saved Files are unchanged and still
  canonicalize to `/tools`.

## Shared configuration

`src/lib/categories.ts` (new) now owns `SECTION_META` (icons/blurbs moved
verbatim from `home-page.tsx`, which imports it) plus `CATEGORY_CONTENT` —
per-category SEO title, description, intro, overview, use cases, formats,
limitations and FAQs. `check-registry.mjs` updated to read `SECTION_META`
from its new location.

## Sitemap & robots

`sitemap.xml` now lists 565 URLs: 4 static + 11 categories + 550 live tools.
No `lastmod` (Phase 2 behavior preserved), no coming-soon tools, no duplicates.
`robots.txt` unchanged.

## Validation tooling

- `scripts/seo-validate.mjs` — extended: parses per-tool sections, expects
  the 11 `/categories/*` sitemap entries, requires BreadcrumbList +
  CollectionPage + ItemList on category pages, and verifies ItemList length
  and `numberOfItems` against registry counts.
- `qa/seo.spec.ts` — sitemap assertion updated 554 → 565 with all category
  paths required.
- `qa/seo-categories.spec.ts` (new, 38 tests) — per-category metadata,
  canonical, OG/Twitter, single H1, JSON-LD types and ItemList accuracy;
  SSR presence of every live tool link; coming-soon exclusion; 404s for
  invalid/legacy/case-variant slugs; search + subcategory filtering; card
  navigation; homepage card links; breadcrumb links; `?cat=` compatibility;
  light/dark themes; overflow checks at 360/390/430/768/1024/1280/1440/1920px;
  keyboard accessibility; orphan check (all 550 tools reachable).
- `qa/breadcrumbs.spec.ts` — updated to assert `/categories/*` crumb targets
  and JSON-LD item URLs (assertions strengthened, not weakened).

## Verification results (standalone production build, localhost:3100)

| Check | Result |
|---|---|
| `npx tsc --noEmit` | clean |
| `node scripts/check-registry.mjs` | pass — 550 live, 550 mappings, 11 categories, 0 issues |
| `npm run build` | pass — **573 static pages** (562 + 11) |
| `node scripts/seo-validate.mjs` | **all checks passed** — 567 pages audited, 567 unique titles, 567 unique descriptions, sitemap 565/565 |
| `qa/seo-categories.spec.ts` | **38/38 passed** |
| `qa/seo.spec.ts` | 21/21 passed |
| `qa/breadcrumbs.spec.ts` + `qa/categories.spec.ts` | 19/19 passed |
| `qa/mission374-production.spec.ts` | 4/4 passed |
| `npm audit` / `npm audit --omit=dev` | 0 vulnerabilities |

First-pass notes: two `seo-categories` failures on first run — `/categories/PDF`
returned 200 once while the standalone server was still warming (curl + rerun
confirm a genuine 404), and the FAQ keyboard test needed `waitForAppReady`
because the app shell is `inert` until hydration. Both resolved; no source
changes were required for the 404.

## Lighthouse — mobile preset, lab data (not field data)

| Category | Perf | A11y | SEO | BP | FCP | LCP | TBT | CLS |
|---|---|---|---|---|---|---|---|---|
| pdf | 73 | 94 | 100 | 100 | 1128 | 1128 | 1686 | 0.000 |
| image | 83 | 94 | 100 | 100 | 902 | 902 | 700 | 0.000 |
| text | 82 | 94 | 100 | 100 | 969 | 969 | 724 | 0.000 |
| converter | 83 | 94 | 100 | 100 | 945 | 945 | 680 | 0.000 |
| document | 83 | 94 | 100 | 100 | 901 | 901 | 668 | 0.000 |
| developer | 86 | 94 | 100 | 100 | 912 | 912 | 543 | 0.000 |
| audio | 88 | 94 | 100 | 100 | 906 | 906 | 470 | 0.000 |
| video | 88 | 94 | 100 | 100 | 904 | 904 | 485 | 0.000 |
| calculator | 89 | 94 | 100 | 100 | 907 | 907 | 458 | 0.000 |
| utility | 87 | 94 | 100 | 100 | 960 | 960 | 507 | 0.000 |
| color | 89 | 94 | 100 | 100 | 907 | 907 | 444 | 0.000 |

LCP equals FCP on every page (~0.9–1.1s) — the H1 is the LCP element and there
are no entrance animations delaying it. CLS is 0 everywhere. TBT scales with
card count (pdf 98 cards → 1.7s; color 14 → 0.44s), still far below `/tools`
(552 cards, 3.4s). Total transfer ~0.45MB per page. Raw reports:
`test-results/lighthouse-phase3/*.json`.

## Preserved

550 live tools, 550 component mappings, 11 categories, 2 coming-soon entries
(still `noindex,follow`, still out of the sitemap and off category pages),
all tool URLs, `?cat=` filtering, Saved Files, branding, themes, privacy
architecture. No analytics or external tracking added.

## Known limitations / remaining SEO work

- Category pages are new — no field data or indexing history yet; GSC
  verification and sitemap resubmission still pending user action.
- 86 short / 79 long tool descriptions remain (Phase 4 content work).
- No sitewide `WebSite`/`Organization`/`SoftwareApplication` JSON-LD (Phase 6).
- `/tools` directory hydration cost and homepage/features LCP animation delay
  remain (Phase 7 performance).
- Category overview/FAQ copy is hand-written per category; it should be
  re-verified if tool capabilities in a section change significantly.
