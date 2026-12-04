# AUTO360 design system

The source of truth for values is `packages/design-tokens/src/index.ts`, whose tests check WCAG contrast. The web CSS variables in `apps/web-erp/src/app/globals.css` mirror it. The specification is docs/spec/AUTO360_UI_UX_MASTER_DESIGN.md.

## Themes (2026-12-04)

Four themes plus "System", chosen from the palette button in the header. All values live in `packages/design-tokens` (`themes`); contrast is tested for every one.

| Theme | Page attributes | Character |
|---|---|---|
| Ivory Luxury (default) | `data-theme="light"` | Warm ivory, white surfaces, bronze and champagne accents, serif page titles |
| Modern Light | `light` + `data-palette="modern"` | Neutral greys, blue accent |
| Midnight Luxury | `data-theme="dark"` | Deep charcoal, muted champagne |
| Slate Professional | `light` + `data-palette="slate"` | Cool slate surfaces, dark sidebar, blue accent, tighter corners |
| System | set before first paint | Ivory or Midnight, following the device, including live changes |

The choice is a per-browser cookie (`erp_theme`), applied by the server so pages do not flash; earlier "light" and "dark" values map to Ivory and Midnight. It is not stored on the user account. Printed documents stay black on white. Mobile apps use the Ivory and Midnight pair.

## Colour tokens (identity v4 "warm minimal luxury", 2026-12-04)

Ivory and warm white surfaces, a bronze accent (champagne in the dark theme), taupe neutrals and a light sidebar. Every text/background pair is ≥ 4.5:1 (tested in `packages/design-tokens`), and a web test keeps `globals.css` identical to the package. Both mobile apps read the same package.

| Token | Light | Dark |
|---|---|---|
| background | #F7F3EC | #14110D |
| surface | #FFFDF9 | #1B1712 |
| surfaceMuted | #F3EDE2 | #242019 |
| surfaceRaised | #FFFEFB | #221D17 |
| text | #2A241D | #F1EADD |
| textMuted | #655A4A | #B7A994 |
| border | #E9E0D0 | #332C22 |
| borderStrong | #D6C9B0 | #473D2F |
| primary | #6F5430 | #D9BD8C |
| primaryHover | #594224 | #E6CFA6 |
| primarySoft | #F3EAD8 | #342A1B |
| onPrimary | #FFFAF1 | #231C12 |
| sidebar | #FBF8F2 | #100E0A |
| sidebarText | #2F2820 | #F1EADD |
| sidebarMuted | #6A5D4C | #AB9D84 |
| sidebarActive | #EFE4CD | #2D2518 |
| sidebarAccent | #6F5430 | #DFC593 |
| sidebarHover | #F3ECDD | #1D1912 |
| sidebarBorder | #E9E0D0 | #2A241B |
| success | #2C6642 | #8BD5A8 |
| successBg | #EAF3E9 | #12281B |
| successBrand | #3F8F5F | #4FB478 |
| danger | #982C23 | #F4ACA3 |
| dangerBg | #FBECEA | #2F1512 |
| dangerBrand | #C4483D | #E0685C |
| warning | #774603 | #ECC476 |
| warningBg | #FBF0DA | #2C210B |
| warningBrand | #BD8118 | #D9A13F |
| info | #2D5274 | #ABCAE6 |
| infoBg | #EBF1F5 | #162433 |

- Semantic **text** colours are darker (light theme) or lighter (dark theme) than the brand colours so text reaches 4.5:1; brand colours are for icons, borders and chart series.
- Dark mode has its own tuned values, not inverted colours.
- See Themes above. `--color-accent` is decorative only (page-title rule), never text.

## Typography

- Fonts: Inter (variable) for Latin and IBM Plex Sans Arabic (400–700) for Arabic. Both are self-hosted through `@fontsource`, so the shop PC needs no internet for them.
- Page titles (h1) use a system serif (`--font-display`; no extra download); Arabic titles stay in IBM Plex Sans Arabic.
- Sizes: page titles 30/40, key figures 28/36, section titles 15, body 14, labels 13, table headers 11 (uppercase, tracked).
- Money and identifiers use tabular numerals (`.tabular`) and are wrapped `dir="ltr"`.
- Amounts are shown as exact decimal strings with thousands separators (`groupDigits`); they are never converted to floating point (T-27).

## Spacing and shape

- 4/8 px grid. Card padding 28 px (20 px on phones), content padding 32 px (16 px on phones); table cells line up with the card padding.
- Radii: 10 px for controls (`--radius-control`), 14 px for cards (`--radius-card`). Hairline borders, soft warm card shadow; raised shadow only for menus and drawers. Motion is restrained and disabled under `prefers-reduced-motion`.

## Layout

- **Sidebar:** warm ivory (deep brown in the dark theme) with the brand mark, collapsible groups, favourites, uppercase group labels and an accent bar on the active item, 244 px expanded or 68 px collapsed on desktop (≥ 1024 px). The preference is kept in the `erp_sidebar` cookie. Below 1024 px it becomes a drawer from the start edge.
- **Header:** 64 px (aligned with the sidebar brand), sticky, translucent. Breadcrumbs (≥ 768 px), the page title on phones, then borderless icon buttons (search, quick jump, language, notifications), a divider and the profile button (name shown ≥ 1280 px). The company switcher appears only when the person belongs to more than one company; otherwise "New company" (platform administrators) is in the profile menu.
- **Filters:** a compact toolbar panel (`filterBar`); period presets are a segmented control (`segmentGroup` / `segmentItem`) with `aria-current` on the chosen one.
- **Content:** maximum width 1440 px.
- **Breakpoints checked:** 1440×900, 768×1024, 390×844. The browser test asserts no horizontal page scroll at 390 px; wide tables scroll inside their card.

## Shared interaction components

- `DataTable`: quick filter, sorting, column choice (kept per table in the browser), 25 rows a page, row selection and CSV of what is on screen (formula-safe). It works on the rows the server sent and says so when the server's cap is reached. On cursor-paged lists (journals, audit) it says it covers the current page only; the account tree keeps its order; statements and the appointment day view keep the plain `Table`.
- `SearchSelect`: a native select with a narrowing box once a list has nine or more options.
- `Toaster`: "Changes saved" after any server action the API accepted.

## RTL

- `dir` comes from the URL locale. Logical properties (`ms-`, `ps-`, `start-`, `text-start`) are used throughout, and directional icons are mirrored (`rtl:-scale-x-100`).
- Codes, numbers and dates are isolated as left-to-right.
- Charts keep a left-to-right time axis in both languages, and the legend starts at the reading edge (T-28).

## Accessibility (WCAG 2.2 AA target)

- Skip link and landmarks: navigation "Main navigation", breadcrumb, main.
- Visible 2 px focus ring. Interactive targets at least 40 px on desktop and 44 px for mobile controls.
- Labels are tied to inputs, errors use `aria-describedby`, and live regions announce journal totals.
- Every chart has an adjacent data table.
- Not yet automated: an axe scan in CI (planned).

## Rules

- No dead buttons: global search and the notification inbox (spec "Web shell") stay hidden until they exist, and are listed as WEB-237 and planned in docs/SCREEN_CATALOG.md.
- No mock data in production screens. The demo mode in the spec will be an isolated, clearly labelled environment (docs/DECISIONS.md).
