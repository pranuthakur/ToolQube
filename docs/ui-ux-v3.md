# ToolQube — Premium Dual-Theme UI/UX Refinement V3

Scope: shared design tokens and shared components only. No tool logic, algorithms, routes, counts of registry entries, or brand assets changed. 374 live tools + 2 coming-soon preserved.

## 1. Root causes addressed

- V2 palette was warm-neutral and slightly grey; text tokens were not sharp enough against light surfaces, and dark mode reused light-ish accent logic.
- Directory result count included coming-soon entries (showed 376 instead of 374 available).
- Buttons were pill-shaped with inconsistent heights; no global focus-visible treatment; inputs used a faint border.
- Upload zones lacked a visible file-selection affordance and format hints.
- Dark mode had no dedicated category surfaces (light pastels leaked into dark chips).

## 2. Light palette (default)

| Token | HEX |
|---|---|
| `--bg` | `#F8FAFC` |
| `--surface` | `#FFFFFF` |
| `--elevated` | `#F1F5F9` |
| `--ink` (headings/body) | `#0F172A` — 17.1:1 on bg |
| `--muted` (descriptions/secondary) | `#526174` — 6.0:1 |
| `--placeholder` | `#64748B` — 4.8:1 |
| `--primary` | `#4F46E5` — white text 6.29:1 |
| `--primary-strong` (hover) | `#4338CA` — 7.9:1 |
| `--secondary` | `#C98D5F` (decorative warmth) |
| `--accent` | `#475467` (neutral labels/icons) |
| `--line` / `--line-strong` | `#E2E8F0` / `#CBD5E1` |
| `--success` / `--warning` / `--error` | `#15803D` / `#B45309` / `#B91C1C` |

## 3. Dark palette (independently designed)

| Token | HEX |
|---|---|
| `--bg` | `#111827` |
| `--surface` | `#1C2433` |
| `--elevated` | `#253044` |
| `--ink` | `#F1F5F9` — 14.2:1 on surface |
| `--muted` | `#AAB8CC` — 7.7:1 |
| `--placeholder` | `#94A3B8` — 6.1:1 |
| `--primary` (text accent) | `#818CF8` — 5.2:1 on surface |
| `--primary-strong` | `#A5B4FC` |
| `--accent` | `#94A3B8` |
| `--line` / `--line-strong` | `#334155` / `#475569` |
| Filled primary buttons | `#4F46E5` bg + white (6.29:1), hover `#4338CA` |

## 4. Brand accent decision

Switched primary to **indigo** (`#4F46E5` light / `#818CF8` dark text accent, `#4F46E5` filled buttons in both themes). Rationale: higher measured contrast than terracotta, modern SaaS feel, and it harmonizes with the developer/document category accents. Terracotta is preserved as a documented revert (`--primary #BC5636`, `--primary-strong #A94B30`, `--primary-rgb 188,86,54` noted in `globals.css`). Logo/brand assets unchanged per instructions.

## 5. Category palettes (per theme)

Light = pastel bg + dark fg; Dark = deep tinted bg + light fg (no light pastels in dark). All pairs ≥4.5:1 (measured; lowest is calculator light at 4.53).

| Key | Light bg/fg | Dark bg/fg |
|---|---|---|
| pdf | `#FEE2E2` / `#B91C1C` | `#3A222A` / `#FCA5A5` |
| image | `#EDE9FE` / `#6D28D9` | `#302747` / `#C4B5FD` |
| document | `#DBEAFE` / `#1D4ED8` | `#20334D` / `#93C5FD` |
| converter | `#CCFBF1` / `#0F766E` | `#193B3A` / `#5EEAD4` |
| text | `#FEF3C7` / `#92400E` | `#3D3220` / `#FCD34D` |
| developer | `#EEF0FF` / `#4338CA` | `#262F52` / `#C7D2FE` |
| audio | `#FCEAF4` / `#BE185D` | `#3B2135` / `#F9A8D4` |
| video | `#F3E8FF` / `#7E22CE` | `#331F4D` / `#D8B4FE` |
| calculator | `#E8F7ED` / `#15803D` | `#1D3328` / `#86EFAC` |
| utility | `#EDF2F7` / `#475467` | `#26303D` / `#CBD5E1` |
| color | `#FFF0EB` / `#C2410C` | `#3D2B26` / `#FDBA74` |

## 6. Typography

DM Sans throughout the interface; Playfair only for hero headline, footer wordmark, logo. Headings 600–700, descriptions 400–500 at ~1.5 line-height. No opacity-based fading; muted text is a real color token, not reduced opacity.

## 7. Component changes

- **Buttons** — `.btn` is now a medium-radius (10px) system: consistent `min-height: 2.5rem`, `0.875rem/600`, restrained shadows, `translateY(-1px)` hover. Global `:focus-visible` outline (2px primary) for links/buttons/role-elements.
- **Inputs** — `.input` uses `--surface` bg, `--line-strong` border, `--placeholder` color, indigo focus ring. Dropzone border strengthened to `--line-strong`.
- **Cards** — radius normalized to 16px, slightly lighter shadow.
- **UploadZone** — tighter (`py-10`), neutral icon chip, visible "Select files" pill, auto-derived "Supported: PDF, PNG…" line from the `accept` map + privacy note.
- **Tool directory** — count line now reads `374 tools · 2 coming soon` (verified live); coming-soon entries remain labeled. Search shows accurate live/soon split.
- **Tool page** — `pt-8`, `mb-8` header, `p-5 md:p-6` workspace card; breadcrumbs/JSON-LD untouched.
- **Navbar** — compact `py-3` (~64px), unchanged structure; Get Started retained as primary CTA (All Tools remains the nav destination).
- **ResultCard / preview dialog** — already token-driven; success-green result card and indigo focus rings now apply automatically.
- **Toast / progress** — neutral dark toast, indigo progress gradient.

## 8. Files modified (this pass)

`src/app/globals.css`, `src/app/layout.tsx`, `src/app/tools/page.tsx`, `src/app/tools/[slug]/page.tsx`, `src/components/upload-zone.tsx`, `qa/final-step9.spec.ts` (palette values), `scripts/ui-shots.mjs`. (Earlier V1/V2 file set unchanged.)

## 9. Verification

- `tsc --noEmit` clean; registry **374 live / 374 mappings / 2 soon**.
- `npm run build` — 386 routes OK; standalone restarted on :3100.
- `npm audit` + `--omit=dev` — **0 vulnerabilities**; `git diff --check` clean.
- **125 Playwright tests, all passing** (fresh): breadcrumbs 4, preview 13, categories 15, ui 8, tools.spec 56, final-step9/10/11/12, fix-step6, fix6a, fix6d.
- Measured: light muted min **6.04:1**, btn-primary **6.29:1** both themes; dark muted **7.73:1**; category pairs all ≥4.5:1.
- Touch targets ≥40px @360–430px, no overflow; theme persistence verified (light default, dark/system/saved respected).
- Screenshots: `qa/shots/v3-before/` and `qa/shots/v3-after/` — 17 matched views each incl. search results, PDF/image categories, organize-pdf, preview dialog, mobile ×3, dark ×3.

## 10. Limitations

- Visual inspection of PNGs was not possible in this session (no image rendering); screenshots are saved for human review — please eyeball `v3-before` vs `v3-after`.
- Category sidebar for the directory was evaluated but not added; the scroll/wrap pill nav already scales to 11 categories without extra navigation steps.
- Logo remains terracotta while UI accent is indigo — intentional per brand-asset boundary; flag if you want the logo re-evaluated later.
- Automated contrast coverage is representative, not a full WCAG 2.2 AA audit.
