# ToolQube — Definitive Premium UI/UX Refinement (Final)

Scope: shared design tokens, fonts and shared components only. No tool logic, routes, registry entries, brand assets or processing behavior changed. **374 live tools + 2 coming-soon preserved.**

## 1. Root causes of previous readability issues

- **Wrong font for dense UI text.** DM Sans renders slightly soft at small sizes; at 13–14px with `text-sm`/`text-[13px]` descriptions, body copy looked thin and faded — especially in Light Mode and at non-retina zoom.
- **Indigo accent** (introduced in V3) felt generic and clashed with the terracotta logo/wordmark — a brand-identity regression the user explicitly rejected.
- **Descriptions used the secondary/muted token** (`#526174`–`#4B5563` range at 13–14px), below the size/weight needed for comfortable scanning of 374 tool cards.
- **Sub-15px body sizes throughout** (`.btn` 14px, `.input` 14.4px, card descriptions 13px) compounded the "faded" perception even where contrast ratios technically passed.
- A subtle dot-grain overlay (`body::before`) added noise without value.

## 2. Font selection

**Inter** (self-hosted via `next/font/google`, `display: swap`, CSS variable `--font-inter`) replaced DM Sans as the single interface font. Inter has superior hinting/x-height and is the de-facto standard for dense SaaS UI; it renders visibly crisper at 13–16px. Verified: computed `font-family` = `Inter, "Inter Fallback", system-ui` and **0 external font requests** at runtime.

- **Playfair Display** retained only for logo wordmark, footer wordmark and hero headline (brand).
- **DM Mono** retained for `.label-mono` eyebrow labels and code contexts.

## 3. Typography system

| Element | Spec | Implementation |
|---|---|---|
| Page h1 | 32–40px / 700 | `text-3xl md:text-4xl font-bold` (unchanged) |
| Section h2 | 22–28px / 600–700 | `text-2xl md:text-3xl font-bold` (unchanged) |
| Tool card title | 16–17px / 600 | `text-base font-semibold` (was 15px) |
| Descriptions | 15px / 400–500, lh ≈1.5 | `text-[15px] leading-relaxed` on new `--desc` token (was 13px muted) |
| Nav labels | 15px / 500–600 | `text-[15px] font-medium` (was 14px) |
| Buttons | 14–15px / 600 | `.btn` `0.9375rem / 600` (was 14px) |
| Inputs | ≥16px | `.input` `1rem` (was 14.4px) |
| Body base | 16px | explicit `font-size: 16px` on `body` |

New `--desc` / `--color-desc` token separates description text from secondary/meta text. Applied to: tool cards, directory subtitle + count + empty state, tool-page description (now `text-base md:text-lg`), upload-zone instructions, hero lede, category blurbs, How-it-works and Why cards.

## 4. Light palette (default)

| Token | HEX | Notes |
|---|---|---|
| `--bg` | `#F8FAFC` | page |
| `--surface` | `#FFFFFF` | cards |
| `--elevated` | `#F1F5F9` | chips, inputs-adjacent |
| `--ink` | `#111827` | headings/body |
| `--desc` | `#374151` | descriptions — 10.3:1 on white |
| `--muted` | `#4B5563` | secondary/meta — 7.6:1 |
| `--placeholder` | `#64748B` | 4.8:1 |
| `--line` / `--line-strong` | `#E2E8F0` / `#CBD5E1` | |

## 5. Dark palette (independent)

| Token | HEX | Notes |
|---|---|---|
| `--bg` | `#111827` | warm charcoal, not black |
| `--surface` | `#1C2433` | cards |
| `--elevated` | `#253044` | |
| `--ink` | `#F8FAFC` | |
| `--desc` | `#CBD5E1` | descriptions — 10.5:1 on surface |
| `--muted` | `#B6C2D2` | secondary — 8.6:1 |
| `--placeholder` | `#94A3B8` | |
| `--line` / `--line-strong` | `#334155` / `#475569` | |

## 6. Restored orange brand

- `--primary`: `#BC5636` (terracotta) light · `#E8A583` dark text-accent (7.5:1 on surface)
- `--primary-strong`: `#A94B30` light · `#F0B49C` dark
- Filled buttons use `--primary-fill` = `#BC5636` in **both** themes → white label 4.64:1 AA; hover `#A94B30` 5.62:1
- Selected/active states, focus rings, progress fill, links and accents all derive from `--primary` — single source of truth
- Logo, favicon, orange wordmark untouched
- Indigo fully removed (no `#4F46E5`/`#818CF8` remains in tokens)

## 7. Major design improvements

- **All Tools directory** — active category is now a solid orange pill with a small category-colored icon chip + count (category identity preserved inside the orange state); inactive pills stay neutral `btn-soft`. Subtitle, live count and empty state use the darker `--desc` token at 15–16px.
- **Tool cards** — 16px titles, 15px/`--desc` descriptions, 44px category icon chips, `p-5` padding.
- **UploadZone** — `text-xl` drop instruction, 15px helper line on `--desc`, orange Select-files button unchanged.
- **Tool pages** — description promoted to `text-base md:text-lg` on `--desc`; breadcrumbs/JSON-LD untouched.
- **Navbar** — 15px/medium nav labels; sticky offset behavior unchanged.
- **Global** — dot-grain overlay removed; `.btn` 15px/600; `.input` 16px; `--desc` color token; dark `.btn-primary` pinned to terracotta.

## 8. Files modified (this pass)

`src/app/layout.tsx` (Inter font), `src/app/globals.css` (tokens, fonts, grain removal, button/input sizes, dark primary fill), `src/app/page.tsx` (description tokens/sizes), `src/app/tools/page.tsx` (orange active pills + desc), `src/app/tools/[slug]/page.tsx` (description), `src/components/tool-card.tsx` (typography/padding), `src/components/upload-zone.tsx` (typography), `src/components/layout/navbar.tsx` (nav size).

## 9. Screenshots

`qa/shots/v4-before/` and `qa/shots/v4-after/` — 17 matched views each: home, tools, PDF/image categories, search, organize-pdf, merge-pdf, image/text/doc tools, preview dialog, mobile ×3, dark ×3. **Limitation:** screenshots could not be visually inspected in-session; please review the pairs.

## 10. Measured results

- Font: Inter self-hosted, **0 external requests**
- Contrast (computed/rendered): light muted min **7.22:1**, btn-primary **4.64:1**; dark muted min **8.62:1**, btn-primary **4.64:1**; `--desc` light 10.3:1, dark 10.5:1; dark `--primary` text accent 7.5:1
- Category icon pairs unchanged from V3 — all ≥4.5:1 both themes

## 11. Verification

- `tsc --noEmit` clean; registry **374 live / 374 mappings / 2 soon**
- `npm run build` — 386 routes OK; standalone restarted on :3100 (200)
- `npm audit` + `--omit=dev` — **0 vulnerabilities**
- **125 Playwright tests, all passing** (fresh, `TOOLQUBE_BASE_URL=:3100`): breadcrumbs 4, categories 15, ui 8, tools.spec 56, final-step9/10/11/12, fix-step6, fix6a, fix6d, result-preview ×13
- Responsive/touch-target/keyboard/theme-persistence covered by the suite (no regressions; no spec changes needed this pass)

## 12. Known limitations

- Automated contrast coverage is representative, not a full manual WCAG 2.2 AA audit.
- Screenshot visual review pending user approval.
- Category icon chips inside active filter pills are small (20px) — decorative, not the sole state indicator (`aria-pressed` + color + weight carry state).

## 13. Live tool count

**374 available · 2 coming soon** — verified in registry and rendered counts.
