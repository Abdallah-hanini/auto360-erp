# AUTO360 UI/UX transformation

The owner asked for a commercial-grade UI/UX transformation of the whole product (2026-12-01). Per the charter ("do not attempt all phases in one change") it is delivered in reviewed slices. Each slice keeps every API contract, business rule, permission and test intact, and passes the full gate before it is committed. This file is the audit, the identity decisions and the per-screen tracker.

## 1. Audit (before)

| # | Finding | Effect | Slice |
|---|---|---|---|
| A1 | Stock Tailwind slate + blue palette and a heavy dark-navy sidebar | Reads like a generic admin template, not a product | 1 |
| A2 | Page titles 28 px, 15 px body, tall nav items (40 px) | Low information density; Finance, Organization and Administration fall below the fold on a laptop | 1 |
| A3 | Breadcrumb repeats Home and the company (already in the company switcher) and truncates ("Ho… › E2E… › Tax set…") | The current page is hard to read | 1 |
| A4 | 15 screens defined their own label style; five radii in use (`rounded-md/lg/xl`); header controls styled one by one | Inconsistent forms and controls | 1 |
| A5 | No loading state between pages; the error screen is a bare red box | The app feels frozen on slow links; failures look broken | 1 (error), 2 (in-page skeletons) |
| A6 | Empty states are a grey sentence without guidance or a next step | New customers do not know what to do | 1–2 |
| A7 | Job board: fixed narrow columns, later columns (Ready) cut off, no status cue | Advisors scroll sideways to find ready cars | 1 |
| A8 | View switchers built per page (ghost buttons, underlined links) | Four different tab styles | 1 |
| A9 | Long record pages (job card ≈ 3 500 px) as one column of cards; most forms are a single row of inline controls | Frequent tasks need scrolling; actions compete | 2 |
| A10 | Lists have no filters beyond a search box on some pages; no sorting | Experienced staff cannot narrow long lists | 2–3 |
| A11 | No keyboard shortcut beyond "/" for search; no command palette | Power users are slowed down | 3a ✅ |
| A12 | Mobile apps (customer, manager) are sign-in shells | Not part of this web transformation; tracked in docs/MOBILE.md | later |

Strengths kept: semantic CSS variables with tested contrast; light, dark and system themes; complete RTL with logical properties; accessible tables (captions, scope); skip link and landmarks; no mock data; server-side permissions.

## 2. Identity v2 (decisions)

- **Character:** calm, precise and workshop-practical. One accent colour, graphite neutrals, hairline borders, very little shadow; colour is reserved for status and the primary action.
- **Accent "petrol"** `#0B6680` (dark theme `#5CC2DB`), with hover and soft-tint variants. It suits automotive work and is not the default framework blue.
- **Neutrals:** canvas `#F5F6F8`, surfaces white, text `#14171F`, muted `#555B69`, borders `#E3E6EB` / strong `#CFD4DC`. Dark theme has its own tuned palette (not inverted).
- **Status:** success, warning, danger and a new info tone, each with a text, tint and brand value. Every text/background pair is ≥ 4.5:1, enforced by `packages/design-tokens` tests. A web test keeps `globals.css` identical to the token package.
- **Type:** Inter (Latin, with `cv11 ss01 ss03`) and IBM Plex Sans Arabic. Page titles 24/32, section titles 15, body 14, labels 13, table headers 12 sentence case (not shouting uppercase).
- **Shape:** controls 8 px, cards 10 px; 4/8 px spacing grid; header 56 px; sidebar 244 px expanded / 68 px collapsed; content 28 px gutters (16 px on phones).
- **Navigation:** a light sidebar with compact items (36 px), an active state as accent-tinted text and icon, quiet group labels, and dividers when collapsed. The breadcrumb starts at the company inside a company; the current page never truncates.
- **Motion:** 150 ms colour and shadow transitions only; skeleton pulse is disabled under reduced motion.

## 3. Component library (`apps/web-erp/src/components/ui.tsx`)

Existing exports keep their names and props, so every screen picks up the new design at once:

- **Existing, restyled:** PageHeader, Card, Notice, EmptyState, Table/th/td, Badge, Ltr, Field, inputClass, buttonPrimary/Secondary/Ghost.
- **New:**
  - PageHeader `eyebrow` and `back` link; Card `description`;
  - `Grid` and `SplitLayout` (record page with a side column);
  - `Tabs` (link tabs with counts);
  - `DescriptionList`;
  - Notice `info`; EmptyState `title`, `icon` and `action`;
  - `Skeleton`;
  - `buttonDanger` and `buttonSm`;
  - `fieldLabel` (one label style for every inline form).
- **Shell:** sidebar, header controls (search, company, language, bell, profile) on one control style; a centred error card with a retry action; an "On this page" bar of section links on the job card (only sections present are offered; the one in view is marked).
- **Not adopted:** a route-level `loading.tsx` skeleton. With it, a form's redirect back to the same page (Next.js 15.5) stayed on "Saving…" (the browser test caught it on the chart of accounts). Skeletons will be used inside pages instead.

## 4. Screen tracker

Status: ✅ done in this slice · ◐ restyled through shared components (layout pass pending) · ☐ not started.

| Area | Screen | Route | Status |
|---|---|---|---|
| Shell | Sidebar, header, breadcrumb, error | all company pages | ✅ |
| Home | Sign-in / company list | `/` | ◐ |
| Home | New company | `/companies/new` | ◐ |
| Dashboard | Executive overview | `/c/[id]` | ◐ |
| Workshop | Job board / list | `/jobs` | ✅ only statuses with jobs get a column; empty statuses fold into a chip row; status cue; tabs; empty state with "New job card" |
| Workshop | New job (check-in) | `/jobs/new` | ◐ |
| Workshop | Job card | `/jobs/[id]` | ✅ section bar, sticky actions column (A9 partly) |
| Workshop | Printouts (job, quote, invoice) | `…/print` | unchanged by design (paper) |
| Workshop | Appointments (day, new, detail, settings) | `/appointments…` | ◐ |
| Workshop | Bays | `/bays` | ◐ |
| Workshop | Labour time | `/labour-time` | ◐ |
| CRM | Customers, customer | `/customers…` | ✅ header "New customer"; record page with vehicles in the main column, details and edit in a side column |
| CRM | Vehicles, vehicle | `/vehicles…` | ✅ record page: service history main, owner/details and edit side |
| Inventory | Parts, part | `/parts…` | ✅ header "Add part"; part page: stock per branch and movements main, price and edit side |
| Inventory | Stock value | `/stock` | ◐ |
| Inventory | Special orders | `/special-orders` | ✅ tabs |
| Inventory | Transfers, transfer | `/transfers…` | ✅ tabs; transfer page: parts main, confirm/cancel side |
| Purchasing | Suppliers, supplier | `/suppliers…` | ✅ header "Add supplier"; supplier page: bill entry and bills main, details and edit side |
| Purchasing | Supplier bills, bill | `/supplier-bills…` | ✅ tabs; bill page: deliveries, payments and cancel main, totals side |
| Finance | Journals, journal, new journal | `/journals…` | ◐ |
| Finance | Chart of accounts | `/accounts` | ✅ list first, "Add account" in the header |
| Finance | General ledger | `/ledger` | ◐ |
| Finance | Trial balance | `/trial-balance` | ◐ |
| Finance | Export centre | `/exports` | ◐ |
| Finance | Fiscal periods | `/periods` | ✅ list first, "Add period" in the header |
| Organization | Branches | `/branches` | ✅ list first, "Add branch" in the header |
| Organization | Company profile, tax, posting, pricing | `/settings/…` | ◐ |
| Administration | Users, user | `/users…` | ✅ list first, "Add staff member" in the header |
| Administration | Roles, role, permission matrix | `/roles…`, `/permissions` | ✅ "New role" in the header (matrix ◐) |
| Administration | Audit trail | `/audit` | ◐ |
| Header | Search, notifications | `/search`, `/notifications` | ✅ tabs (notifications) |

## 5. Slice 2a (done)

- Empty states on 27 screens carry an icon; parts and suppliers offer a jump to their add form, and the job list offers "New job card".
- Page headers: the title keeps at least 18rem (or the full width), so on phones the actions wrap below it instead of squeezing the title (seen on the Arabic trial balance).
- Job board: statuses without jobs collapse into one chip row, so every job is in view without sideways scrolling.

## 6. Slice 2b (done)

- **One rule for lists:** the list comes first; the create form follows; a primary "Add …" button in the page header jumps to it (`JumpAction`). Applied to customers, parts, suppliers, roles, chart of accounts, branches, users and fiscal periods.
- **One rule for record pages:** the work (vehicles, service history, stock, bills, deliveries, payments, transfer lines) in the main column; the record's facts (`DescriptionList`) and its edit form in a 340 px side column from 1280 px (stacked below). Applied to customer, vehicle, part, supplier, supplier bill and transfer pages.
- Inline forms use 12 px spacing between fields and rows.

## 7. Slice 3a (done)

- **Quick jump (Ctrl/⌘ + K):** a palette of the pages the person can open (the same role-filtered list as the sidebar), filtered as they type in either language (Arabic letter variants and diacritics folded), with arrow keys and Enter. It is a combobox with a listbox, and is also opened from a header button (A11).
- **Automated accessibility scan (axe-core 4.10, WCAG 2.0/2.1/2.2 A and AA):** the browser test scans ten key pages (dashboard, job board, job card, parts, suppliers, supplier bills, transfers, trial balance, chart of accounts, users) in English and Arabic and fails on any serious or critical violation. The first run found none.
- **Journal form:** a server error ("not balanced") disappears as soon as the entry is edited, instead of staying next to a now-balanced entry.
- **Back links** on the new journal, new job card and new appointment pages.
- **Test reliability:** the notification bell check reads the count after the bell's own request settles (it had failed by milliseconds).

## 7b. Design v3 (2026-11-30): a more professional frame

- Dark ink sidebar with the brand mark and an accent bar on the active page; a calm 64 px header with borderless tools and a named profile button; the company switcher only for people in several companies.
- Filter toolbars with segmented period presets instead of full cards; uppercase tracked table headers aligned to card padding; larger page titles and key figures; 12 px card radius.
- Tokens and rules: docs/DESIGN_SYSTEM.md (identity v3).

## 8. Next slices

- **Slice 2:**
  - record-page layout with a side column (job card first, then part, supplier, bill, customer, vehicle);
  - grouped forms (form sections instead of single rows);
  - empty states with next steps on every list;
  - page header actions for the primary task of each list.
- **Slice 3b:**
  - list filters and sorting (server-side, from the existing query parameters);
  - dashboard chart styling (done in v3b: KPI trends and change vs previous month; filter toolbars on every list; settings tab strip);
  - form sections on the settings pages; a layout pass on appointments, bays, labour time, journals, ledger and trial balance;
  - widen the accessibility scan to every page.
- **Mobile apps:** a separate track (docs/MOBILE.md), sharing the same tokens.

## 9. Identity v4 and redesign pass (2026-12-04)

The owner asked for a complete "warm minimal luxury" redesign of the product.

### Audit

Almost every screen is built from `components/ui.tsx` and the tested colour tokens, so identity, type, spacing and shape change in one place and reach every module. The shell already had grouped collapsible navigation, breadcrumbs, search, quick jump, notifications and a profile menu. Gaps: lists without sorting, column choice or export; long dropdowns without search; no confirmation after saving; a dashboard without workshop, inventory or recent-transaction panels. Not in the product at all, so not redesigned: HR and employees, a separate expenses module, point of sale, purchase orders. Both mobile apps are still foundations (status screen; customer development sign-in).

### Done

- Identity v4 (docs/DESIGN_SYSTEM.md) on every web screen; the mobile apps take the same colours from the token package.
- `DataTable` on customers, vehicles, parts, stock value, suppliers, supplier bills, special orders, transfers, job cards (list), users, journals and audit (current page only), chart of accounts (filter and columns; tree order kept), and the receivables, payables, low-stock, stock-movement and top-customer reports (all rows, no browser CSV). Printing includes every matching row.
- `SearchSelect` for long dropdowns; "Changes saved" notification; navigation progress bar.
- Dashboard: open work, inventory value (with ledger match) and recent journals, by permission.
- Charts load only the ECharts parts used (src/lib/echarts.ts): dashboard script 1832 → 1296 kB uncompressed, measured on the production build.
- Transfers also use DataTable; short forms outline and focus a refused field.
- Fixed a flaky session test that could fail on random ciphertext.

### Defects found and fixed

- The route `loading.tsx` added earlier the same day left forms stuck on "Saving…" after a successful save. Removed; do not add route-level loading files over server-action forms without running the browser suite.
- The "New appointment" shortcut led to a not-found page; it now opens the appointment board.
- Favourite buttons made some field labels ambiguous to the browser suite; those selectors are now exact.

### Not done

- Server-side filtering and sorting across all pages of journals and audit. The appointment day view, financial statements and small summaries keep plain tables on purpose.
- Bulk changes: only selection for export. No bulk edit or delete was invented for financial or stock records.
- Server-side filters and pages for lists beyond the API's caps; the table says when a cap is reached.
- Short inline forms show the first error above the form; refused fields are outlined and focused, but without their own message.
- Report comparison periods and drill-down exist only where they did before.
- CSV from a table is made in the browser from rows already shown, so it is not written to the audit trail; the audited exports remain in the export centre.
- Not tested: real phones or tablets, the mobile apps on a device, browsers other than Chromium.

## 10. Theme system and polish (2026-12-04)

Done: four global themes with a header switcher; champagne accent rule under page titles; menus, dialogs and toasts ease in (off under reduced motion); buttons give press feedback; headings of long tables stay in view; both chart types redraw on a theme change; demo-mode surfaces follow the theme.

Checked on the production build with the synthetic demo company: dashboard, customers, job cards, new journal, low stock and users in all four themes (axe WCAG A/AA: no violations; screenshots reviewed for a sample); Arabic at 390 px in three themes without horizontal overflow; no console errors.

Not done from the wider brief: point of sale, HR, expenses and purchase orders (modules do not exist); server-side pagination and filtering for the long lists; table context menus; loading skeletons on navigation (a progress bar is used); customer activity timeline and segmentation; server-stored theme preference; mobile app screens and device testing.

## 11. Part categories (2026-12-04)

Parts → Categories: add, rename (English and Arabic), switch off. A part takes one category or none; the parts list shows and filters by it. Categories are one level (no sub-categories) and do not change stock, cost or posting.

## 12. Inventory filters and category views (2026-12-04)

- Parts: search (SKU, name, brand), brand, branch and inactive parts; stock choices (all, in stock, needs reorder, no stock) and category chips, each with a count under the other filters; removable chips for what is applied; a status for each part. Filters live in the URL and are applied by the API.
- Categories: a card per category with parts, parts in stock, stock value and share of the total, linking to its parts.
- Stock value: value by category above the table; choosing a category narrows the table and its total. The ledger reconciliation always covers all stock.
- "Needs reorder" is the low-stock report rule at any branch looked at. "No stock" is nothing on hand in all branches looked at. Counts and values cover only the caller's branches.
- The parts list shows at most 500 parts and says how many match; it has no server-side paging yet.

## 13. Job cards (2026-12-04)

- Filters live in the URL and are applied by the API (`GET job-board`): which jobs (open, delivered, cancelled, all), attention (overdue, no technician), search, technician, branch, category, status. Each choice shows how many jobs it gives with the other filters kept.
- Board: four stages (waiting to start, in the workshop, quality check, ready for delivery); every card names its status. Only open work is on the board; everything else is the list.
- Overdue is marked in words as well as colour. Job page: progress through the lifecycle and the category.

## 14. Appointments (2026-12-04)

- Branch, day, view and filters live in the URL. The week strip moves between days and marks closed ones; day figures and status counts are for the chosen day.
- Day view: one row per slot with bays as marks and words, a card per booking, a note for cars still on a bay, and booking from a free time. List view for scanning and export.
- Status is always written, with colour only as a second cue.

## 15. Confirmations, New menu and money owed (2026-12-05)

- `ActionButton` takes `confirm`: a dialog (Cancel or Escape leaves everything as it is) before removing a role from a person, deleting a role, resetting a password and removing a photo. Use it for any one-click action that cannot simply be undone. Forms that already require a reason (journal reversal, period close, voiding time) are unchanged.
- Header "New" menu: the dashboard's permitted shortcuts on every company page, from 640 px up.
- Dashboard "Money owed": totals from the two aging reports as of today, with links; a mismatch with the control account is flagged.
