# ToolQube SEO Phase 6

Local Windows production verification, 19 December 2026. HEAD remained at 1ce9d90. Phase 2–5 changes were present before work began. No commit, push, deployment or Phase 7 work.

## Inventory and Phase 5 follow-up

The pre-change production crawl measured 567 HTTP pages with unique titles and descriptions and 565 sitemap URLs. A timed baseline rebuild produced 573 static pages. Registry and content checks found 550 live tools and mappings, 550 SEO records, 11 live sections and categories, and two placeholders. Phase 5 recorded **1,400 passed and five failed**, followed by successful targeted reruns.

* On Windows, requesting /tools/merge-pdf then /tools/MERGE-PDF returned 200 twice on the previous build. Tool routes now mirror categories with dynamicParams disabled. generateStaticParams still includes all 552 registry entries. Uppercase first, lowercase, uppercase, lowercase returned 404/200/404/200. After a standalone restart, lowercase, uppercase, lowercase returned 200/404/200. The category PDF/pdf pair returned 404/200. Unknown tools returned 404. Both PDF placeholders returned 200 across restart. This verifies the exercised orders and paths.
* The Phase 5 report already recorded six recommendations per live tool. The bounded section contains exactly seven anchors including Explore more. There is one heading and six distinct tool links on each page. The footer contains 21 anchors, of which 17 go to tools or categories (six popular tools plus eleven categories) and four to static pages. An unbounded scan from the related heading on Merge PDF reaches 28 anchors. No existing scoped validator produced 17 recommendations. The source of an external count of 17 cannot be identified without its selector. The updated validator checks section multiplicity and all seven anchors.
* The graph counts unique source paths per target, including a self-link. The first six live tools in the shared footer are Merge PDF, Split PDF, Organize PDF, Extract PDF Pages, Rotate PDF and Optimize PDF. Each receives links from all 567 pages, including itself. The report now also shows incomingFromOtherPages (566 for each). Repeated links on one page do not increase the count. Navigation is intact.
* The three image tests now scope comparison text to the result container with its download control. The existing decorative Lucide arrow remains intact. Registry QA now reads TOOL_ICONS in tool-icons and SECTION_ICONS in tools-directory.

## Raw JSON-LD inventory

| Page group | Pages | Before | After |
|---|---:|---|---|
| Home | 1 | none | WebSite and WebPage |
| Directory | 1 | none | CollectionPage |
| About | 1 | none | AboutPage |
| Features | 1 | none | WebPage |
| Categories | 11 | CollectionPage, ItemList, BreadcrumbList | Same types, linked IDs |
| Live tools | 550 | BreadcrumbList | WebPage, WebApplication, BreadcrumbList |
| Coming soon | 2 | BreadcrumbList | WebPage and BreadcrumbList |

All prior top-level blocks parsed. No top-level Organization, FAQPage, SoftwareApplication, WebApplication or other types were present. Category markup repeated the site inline without a stable identifier and left its list disconnected. Prior breadcrumbs had no IDs. The earlier crawl checked canonical and domain consistency. It was not a full vocabulary conformance test.

The server-only render path emits individually parseable, linked JSON-LD blocks to retain existing breadcrumb and category consumers. The homepage defines /#website once. Pages refer to it through isPartOf, define #webpage and reference #breadcrumb, #list or #application where applicable. The directory avoids a second 550-item list. Category counts, names, positions, link order and visible titles are compared against the filtered live registry. The same breadcrumb items drive accessible navigation and schema. Serialization escapes markup delimiters, ampersands and Unicode separators after JSON encoding. No uploaded data, browser state or processing results enter metadata.

### Evidence and eligibility

* [Schema.org WebApplication](https://schema.org/WebApplication) supports browser requirements. The registry provides names, categories and short feature text. Phase 4 supplies descriptions. JavaScript and modern browser support are required, and APIs vary. No verified per-tool OS matrix exists. No operating systems, commercial offers, versions, reviews or ratings were inferred. Free access is explicit. These apps lack the offer and review or rating evidence required by [Google software app guidance](https://developers.google.com/search/docs/appearance/structured-data/software-app).
* [Google site names](https://developers.google.com/search/docs/appearance/site-names) supports homepage WebSite. No SearchAction or search endpoint was added. The brand and site are known, but About does not identify a separate verified publisher. [Organization](https://developers.google.com/search/docs/appearance/structured-data/organization), publisher, profiles and organization logo assertions are omitted. The existing /icon-512.png returned HTTP 200 as a 512-pixel-wide PNG and supplies the card logo.
* [Google updates](https://developers.google.com/search/updates) document retirement of FAQ rich results. No separate interoperability consumer justified duplicating visible FAQs in JSON-LD. All existing FAQ content stays visible. [Breadcrumb guidance](https://developers.google.com/search/docs/appearance/structured-data/breadcrumb) informed the canonical trail. [CollectionPage](https://schema.org/CollectionPage) and ItemList describe actual collections without implying a carousel.
* The two placeholders retain noindex, follow and sitemap exclusion. No software markup appears there or on tested errors. No unpublished content was submitted to external validators. Google eligibility, indexing, crawler caching and third-party card display require separate public checks after an authorized deployment.

## Sharing and assets

Root layout owns metadataBase. Each page supplies complete title, description, canonical, Open Graph and X fields through pageMetadata. Directory metadata moved from a shared layout to a server page wrapping the original client directory. SITE_URL follows NEXT_PUBLIC_SITE_URL at build time. Next serializes the root canonical and og:url without the trailing slash, equivalent to the root URL in JSON-LD. All images use absolute URLs. The locale is en_US for English previews. There are no invented handles.

The offline Playwright canvas generator reads the existing build's local Latin Inter WOFF2, TQ PNG, Lucide vectors, section colors and registry. It measures wrapped titles and rejects overflow. Run node scripts/generate-social.mjs with Node 24 and Chromium after a local production build when changing titles or counts. Include public/social in any future release and refresh standalone assets before restarting. Ordinary builds consume these pre-generated JPEGs. No runtime image routes, extra page hydration, remote rendering, CDN calls by the generator or new sitemap URLs. Existing next/font build behavior is unchanged.

The 567 distinct image URLs returned JPEGs matching the local files, fully decoded at 1200 × 630. Total 32,871,772 bytes, range 45,127–68,022. Rendering took 10.413 seconds outside the build. [Reviewed contact sheet](seo-social-previews.jpg) covers all 11 categories, Home, directory, Merge PDF and Image Alpha Premultiplication Converter. Visual review was representative. Narrow crops can omit the edge artwork.

## Quality gates

Node 24 commands from the repository root against the standalone preview on 3100. The full and production npm audits both reported zero vulnerabilities after retrying the sandbox network failure with registry access.

| Gate | Result |
|---|---|
| tsc --noEmit | Passed |
| node scripts/check-registry.mjs | 550 mappings, zero missing or extra components and no missing icons |
| node scripts/seo-content-check.mjs | 550 unique SEO titles and descriptions, zero warnings or failures |
| node scripts/seo-links-check.mjs | 567 pages, 550/550 related sections, 0 broken links, orphans, self or duplicate picks, depth 1–2 |
| node scripts/seo-validate.mjs | 567 unique titles and descriptions, sitemap 565, no corruption or legacy domains. Two descriptions below 70 and two above 160 across all pages |
| node scripts/seo-schema-check.mjs | 567 passed, 550 apps, 563 breadcrumb lists, 11 category lists, 12 collections, 554 WebPages, one AboutPage and one WebSite |
| Social and schema | 567 OG and large X cards, no malformed blocks, duplicate entities, broken images, unexpected indexable placeholders or unresolved checked IDs |
| robots.txt | 200, allows / and advertises the centralized sitemap |

The initial custom check flagged two root URL comparisons on one page. Inspection confirmed identical origin-only canonical and OG URLs. The checker now expects Next's serialized root format. [Coverage](seo-schema-coverage.json) distinguishes syntax, selected semantic checks, project errors and eligibility limitations. The custom auditor checks the project's HTML and schema shapes. It is not a general Schema.org or official Google validator.

## Build and performance

Baseline standalone 66.76 s, VERCEL=1 64.99 s, final standalone 59.41 s. Each generated 573 static pages. Timings include local cache and machine variability. They do not establish a speed improvement. Vercel mode checks framework compilation only. Builds emitted the existing legacy Node rendering warning.

One fresh Chromium context per category, first live tool, no throttling, through load plus 1.5 seconds. scripts/seo-perf-sample.mjs uses CDP encoded bytes and completed requests. LCP and CLS are short-window browser observations. TBT here is a proxy summing long-task excess over 50 ms during that window, without Lighthouse's FCP-to-interactive boundaries. Results are single local samples, unsuitable for field or ranking claims. Each cell shows before → after.

| Tool | HTML bytes | JS bytes | Requests | LCP ms | CLS | Blocking ms |
|---|---:|---:|---:|---:|---:|---:|
| merge-pdf | 13732 → 14385 | 654845 → 654845 | 40 → 40 | 244 → 224 | 0 → 0 | 96 → 98 |
| image-resizer | 13653 → 14258 | 656680 → 656680 | 40 → 40 | 188 → 160 | 0 → 0 | 37 → 40 |
| docx-to-pdf | 13149 → 13806 | 668213 → 668213 | 41 → 41 | 220 → 188 | 0 → 0 | 33 → 58 |
| pdf-to-jpg | 12911 → 13613 | 654832 → 654832 | 40 → 40 | 484 → 232 | 4.8e-05 → 0 | 222 → 38 |
| word-counter | 13420 → 14054 | 309358 → 309358 | 34 → 34 | 188 → 196 | 0 → 0 | 49 → 4 |
| json-formatter | 11844 → 12558 | 334293 → 334293 | 36 → 36 | 208 → 196 | 0 → 0 | 0 → 6 |
| audio-trimmer | 12668 → 13315 | 333574 → 333574 | 36 → 36 | 156 → 148 | 0 → 0 | 4 → 0 |
| video-thumbnail-extractor | 11923 → 12614 | 333158 → 333158 | 35 → 35 | 172 → 208 | 0 → 0 | 23 → 0 |
| percentage-calculator | 11139 → 11784 | 313915 → 313915 | 34 → 34 | 256 → 188 | 0 → 0 | 5 → 5 |
| password-generator | 11816 → 12503 | 313361 → 313361 | 34 → 34 | 184 → 256 | 0 → 0 | 3 → 12 |
| color-palette-generator | 12049 → 12711 | 312867 → 312867 | 34 → 34 | 220 → 288 | 0.002606 → 0.002606 | 5 → 53 |

No JS transfer or request-count change in the 11 pairs. HTML increased 605–714 bytes per sampled tool. LCP and long-task measurements vary in both directions.

## File inventory

* Server pages under src/app for home, about, features, tools, tools/[slug] and categories/[slug], plus root and tools layouts. src/components/page-seo.tsx and json-ld.tsx implement metadata and typed entities. breadcrumbs.tsx uses shared serialization. tools-directory.tsx retains the client directory.
* scripts/generate-social.mjs, seo-schema-check.mjs and seo-perf-sample.mjs are new. check-registry.mjs and seo-links-check.mjs were adjusted. Generated JPEGs live under public/social.
* qa/seo-structured-data.spec.ts and qa/seo-social-metadata.spec.ts are new. seo.spec.ts and seo-categories.spec.ts require the upgraded card type. The compressor, converter and watermark comparison tests use scoped locators.
* docs includes this report, seo-schema-coverage.json, seo-social-previews.jpg and refreshed prior coverage files. The working tree includes uncommitted earlier phases. No processing algorithm, privacy behavior or tool inventory change.

## Regression and release decision

The fresh production standalone suite ran with three workers, overriding the repository default of one, and retries disabled. First pass took 2,745 seconds (45 min 45 s), with **1,405 passed, 7 failed, 0 skipped** out of 1,412. All seven unchanged cases passed together on a separate one-worker run in 43.5 seconds with retries disabled.

| First-pass failure | Observed symptom | Single-worker rerun |
|---|---|---|
| fix-step5:22 | Optimize PDF action unavailable after upload, 120 s timeout | Passed, 6 pages retained |
| mission550-b-browser:96 | Video merger download unavailable within 25 s | Passed |
| mission550-c-browser:164 | Scene preview time 0.25 s, expected above 0.5 s | Passed |
| pdf-to-excel:72 | Image-only PDF filename absent | Passed |
| phase2b:92 | Split PDF thumbnails missing | Passed |
| phase2f:79 | Second Optimize PDF filename absent | Passed |
| phase2h:39 | JPG to PDF upload row missing | Passed |

The upload and media timing failures are consistent with load-sensitive readiness issues. Passing unchanged on rerun does not establish infrastructure as the sole cause. No reproducible processing failure was identified. No assertion was dropped and no application code was changed between runs.

First-pass suites passed in full — core SEO 21, categories 38, content 14, internal links 8, breadcrumbs 4, structured data 4 and social metadata 3. Raw Googlebot, Twitterbot and facebookexternalhit responses passed. The affected image suites passed 12 compressor, 8 converter and 8 watermark tests.

**Ready for local review with a regression stability caveat.** No uninterrupted full-suite pass is claimed. The preview remains at http://localhost:3100/ and the ten requested local URLs were rechecked after regression. The tree has uncommitted changes from multiple phases, including generated assets. No changes staged by this task. Preserve public/social with the source. Remaining work is a deployment decision, live social crawler and public validation checks after deployment, and separate investigation of intermittent browser timing. Performance optimization remains deferred.
