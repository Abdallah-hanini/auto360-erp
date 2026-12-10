# Frontend audit

**Score: 60 / 100** (web ERP alone would score about 70; the two mandatory mobile apps are placeholders)

## Web ERP (`apps/web-erp`)

| Aspect | Finding |
|---|---|
| Structure | Next.js 15 app router; 82 pages under `app/[locale]/c/[companyId]/…`; data loaded in server components; changes go through 79 server actions; 46 client components for interaction |
| API integration | Generated typed client (`@erp/api-client`). 9 direct `fetch` calls, all for binary or multipart data (photos, logo, export download) or the notification counter, each justified |
| Business logic in UI | None of substance. Display-only money sums on the printed wash invoice and the order form preview (AUD-022) |
| Validation | Shared zod schemas validate forms on the server before calling the API; the API validates again |
| Errors | `ProblemNotice` renders API problems; 403 for demo sessions shows a specific message; one `error.tsx` boundary |
| Loading | No `loading.tsx` (removed twice, AUD-024); a navigation progress bar instead; no `Suspense` boundaries around slow reports |
| Empty states | Present on list pages (`EmptyState` component) |
| i18n / RTL | English and Arabic; `dir` switching; Arabic layout checked by browser tests |
| Accessibility | axe scan (WCAG 2.2 A/AA, serious and critical) in the browser suite; 16 px inputs and 44 px targets on phones; checkboxes and inline links still small (`docs/MOBILE_UX.md`) |
| Responsive | Bottom bar, module picker and table-to-card layout below 768 px; no horizontal page scroll on 144 screens at 390 px (measured 2026-12-07) |
| Design system | Tokens (`packages/design-tokens`) and a local component set (`components/ui.tsx`). `packages/web-ui` contains one component and is effectively unused |
| State management | Server components + URL state + small local state; no global client store, which is appropriate |
| Large components | `jobs/[jobId]/page.tsx` 720 lines, `c/[companyId]/page.tsx` 538, `appointments/page.tsx` 537, `QuoteCard.tsx` 433 |
| Known defect | Intermittent React hydration error #418, cause "not proven" (AUD-017) |
| Re-renders / memory leaks | **Not Verified**: no profiling done. `TableCards` uses a `MutationObserver` per table, which is disconnected on unmount (`components/TableCards.tsx`) |
| Bundle size | **Not Verified**: no bundle analysis in the repository. The marketing film (`src/campaign`, 1,920 lines) is part of the same app (AUD-025) |

## Are buttons, forms and actions connected to real functionality?
**Yes, for the web ERP, as far as the browser suite covers it.** The 70 browser checks drive real forms against a real API and database, across every module: accounting, workshop, billing, stock, purchasing, car wash, reports, users and roles. All 82 pages are opened by the all-screens check. No fake data or hardcoded responses were found in production paths.

## Mobile apps
- `apps/customer-mobile` (866 lines): sign-in foundation, health panel, language switch, and the notice "Business modules are not implemented yet".
- `apps/manager-mobile` (258 lines): health panel and the same notice.
- These are **placeholders**, not products (AUD-006).

## Recommendations
1. Fix #418 at the root (server/client date and locale formatting) (S–M).
2. Add `Suspense` boundaries with skeletons for reports and the dashboard (S).
3. Split the job card page into section components (M).
4. Move the marketing film out of the ERP app (S).
5. Add `@next/bundle-analyzer` and a size budget in CI (S).
6. Plan the two mobile apps as real projects with their own scope and API (L).
