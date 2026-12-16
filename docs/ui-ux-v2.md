# ToolQube — Premium UI/UX & Visual Design Refinement V2

Date: 2026 (post-V1 light-theme pass). Scope: shared design system only — no tool logic, algorithms, counts, or routes changed.

## 1. Summary

V2 replaces the warm cream palette with a cooler, brighter SaaS-neutral system, introduces a category accent system prepared for all 11 planned categories, switches interface typography to DM Sans (Playfair retained for brand/marketing moments), compacts the All Tools directory for fast browsing, and shrinks tool cards to a dense, scannable format.

## 2. Color palettes

### Light (default for new users)

| Token | HEX | Use |
|---|---|---|
| `--bg` | `#FAFAFC` | page background |
| `--surface` | `#FFFFFF` | cards, dialogs, inputs rest |
| `--elevated` | `#F5F7FA` | subtle fills, icon chips |
| `--ink` | `#20242C` | headings/body (14.9:1 on bg) |
| `--muted` | `#667085` | secondary text (4.77–4.97:1) |
| `--primary` | `#BC5636` | brand accent, primary buttons (4.64:1 w/ white) |
| `--primary-strong` | `#A94B30` | hover/active (5.6:1) |
| `--secondary` | `#C98D5F` | decorative warmth, selection, step numbers |
| `--accent` | `#475467` | neutral slate labels/icons |
| `--line` | `#E5E7EB` | borders |
| `--success` | `#15803D` | result card accent |
| `--warning` | `#B45309` | status |
| `--error` | `#B91C1C` | status |

Note: the proposed `#C26042` primary measured only 4.16:1 with white text, so `#BC5636` was adopted — the closest passing terracotta.

### Dark

`--bg #14171D` · `--surface #1D2129` · `--elevated #262B35` · `--ink #EEF1F6` · `--muted #A5ADBA` · `--primary #E08A67` · `--primary-strong #C96F4E` · `--secondary #D9A26A` · `--accent #9AA7B8` · `--line #2E3440`. Dark primary buttons keep the deeper `#B85537` fill (4.78:1). Dark is a cooler neutral ramp, not an inversion of light.

## 3. Category accent system

11 accent pairs live as `--cat-<key>-bg/fg` tokens plus `.cat-<key>` classes in `globals.css`. `SECTION_ACCENT` in `src/lib/tools.ts` maps the 7 existing sections; audio/video/calculator/color tokens are reserved for future categories. Every foreground passes ≥4.5:1 on its pastel and on white.

| Key | Icon bg | Icon fg |
|---|---|---|
| pdf | `#FDECEC` | `#B42318` |
| image | `#F1ECFF` | `#6D28D9` |
| document | `#EAF2FF` | `#1D4ED8` |
| converter | `#E6F7F5` | `#0F766E` |
| text | `#FFF4E2` | `#B45309` |
| developer | `#EEF0FF` | `#4338CA` |
| audio | `#FCEAF4` | `#BE185D` |
| video | `#F3E8FF` | `#7E22CE` |
| calculator | `#E8F7ED` | `#15803D` |
| utility | `#EDF2F7` | `#475467` |
| color | `#FFF0EB` | `#C2410C` |

Applied to: tool-card icon chips, homepage category cards, hero-art chips, All Tools selected-category pills, and the tool-page category badge.

## 4. Typography

DM Sans now carries all interface headings, tool titles, cards, buttons and descriptions. Playfair Display is retained only for the hero headline, footer wordmark and logo — the "marketing headline" role. Markdown-export body text also moved to DM Sans.

## 5. Component changes

- **Navbar** — slightly reduced padding (`py-3.5→py-3`, `gap-6→gap-5`); structure, links, theme toggle and Get Started CTA unchanged.
- **Homepage** — tighter hero (`pt-14/20`, `pb-12/16`), section spacing `pb-24→pb-16/20`, DM Sans section headings, category cards use accent chips, privacy band moved to cool slate `#1D2433`, CTA/step numerals restyled.
- **All Tools** — compact header (`pt-10`, `mb-6`), larger pill search with clear (×) button, live "N tools in X matching …" count (`aria-live`), category pills with icons + counts that scroll horizontally on mobile and wrap on desktop (scales to 11 categories), denser `gap-4` grid at `sm:2 / lg:3 / xl:4` columns.
- **ToolCard** — compact `p-4` layout: 40px accent icon chip, 15px semibold title, 2-line clamped description, always-visible directional arrow (hidden for "soon"), subtle hover lift. Replaces the previous tall card with hover-reveal CTA.
- **Tool page** — DM Sans title, category rendered as an accent badge (`PDF Tools · Organize`), breadcrumbs and JSON-LD untouched.
- **ResultCard** — retinted from warm accent to success green (`#15803D` family) to signal "done"; Preview/Download/Save actions unchanged.
- **UploadZone** — icon chip moved to neutral elevated surface.
- **SavedFiles** — count badge contrast fixed (bordered surface instead of `--line` fill).

## 6. Files

Modified: `src/app/globals.css`, `src/app/layout.tsx`, `src/app/page.tsx`, `src/app/tools/page.tsx`, `src/app/tools/[slug]/page.tsx`, `src/app/about/page.tsx`, `src/app/features/page.tsx`, `src/lib/tools.ts`, `src/components/tool-card.tsx`, `src/components/hero-art.tsx`, `src/components/layout/navbar.tsx`, `src/components/result-card.tsx`, `src/components/saved-files.tsx`, `src/components/upload-zone.tsx`, `src/components/tools/text-tools.tsx`, `qa/final-step9.spec.ts` (palette values), `qa/result-preview-visual.spec.ts` + `qa/breadcrumbs.spec.ts` (explicit theme, from V1).
Created: `scripts/ui-shots.mjs` (repeatable screenshot harness), this doc. Untracked legacy: `qa/breadcrumbs.spec.ts`, `src/components/breadcrumbs.tsx` (from the breadcrumb task).

## 7. Verification

- `tsc --noEmit` clean; `check-registry.mjs 374` → **374 live / 374 mappings**.
- `npm run build` — 386 routes, success; standalone restarted on :3100.
- `npm audit` + `npm audit --omit=dev` — **0 vulnerabilities**.
- Targeted Playwright (fresh runs): breadcrumbs 4, result-preview suites 13, categories 15, ui 8, final-step9/10/11/12, fix-step6, fix6a, fix6d, tools.spec 56 → **all passing** (two spec corrections: pill accessible names via `aria-hidden` counts; palette hex updates).
- Measured contrast: light muted min **4.77:1**, btn-primary **4.64:1**, chips **4.64:1**; dark muted **7.13:1**, btn-primary **4.78:1**. Category fg ≥4.5:1 on both pastel and white.
- Touch targets ≥40px at 360–430px; no horizontal overflow; keyboard flows verified.
- Screenshots: `qa/shots/v2-before/` and `qa/shots/v2-after/` (16 views each: home, tools, filtered directory, 4 tool pages, preview dialog, mobile ×3, dark ×3, full-page).

## 8. Limitations

- Category accents cover the 5 live sections (data→developer, utilities→utility mappings); audio/video/calculator/color tokens exist but render nothing until those categories ship.
- Category pills show full "X Tools" labels for accessible-name compatibility; counts are `aria-hidden` (announced via the live results line instead).
- Per-tool internals (canvas presets, export templates) intentionally keep their content colors — they are output artifacts, not theme chrome.
- Automated contrast checks are representative, not a full WCAG 2.2 AA audit.
