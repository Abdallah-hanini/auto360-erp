# Code quality report

**Score: 70 / 100**

## Measurements (commit `7746133`, 2026-12-10)

| Check | Result | How measured |
|---|---|---|
| Lint (`pnpm lint`) | Pass | ESLint, all packages |
| Type check (`pnpm typecheck`) | Pass | `tsc --noEmit`, strict |
| Format (`prettier --check`) | Pass | CI step |
| `TODO` / `FIXME` / `HACK` | 0 | `git grep` over source |
| `any` types | effectively 0 (6 grep hits, all in comments or a variable named `any`) | `git grep` |
| `@ts-ignore` / `@ts-expect-error` | 0 | |
| `eslint-disable` | 6, all `@next/next/no-img-element` with a stated reason | |
| `console.log` | 0 | |
| Empty `catch {}` | 1 (inline theme script `apps/web-erp/src/lib/theme.ts:23`, deliberate) | |
| Non-null assertions `!.` | 12 | |
| Repeated 8-line blocks | 2,533 of 47,126 non-trivial lines (5.4%) | sliding-window script; no jscpd installed |
| Largest hand-written files | `scripts/e2e-web.mjs` 3,195; `workshop/job.service.ts` 1,448; `purchasing.service.ts` 849; `billing.service.ts` 762; `jobs/[jobId]/page.tsx` 720 | `wc -l` |

## Problems

### Duplication (AUD-011, AUD-021)
- `scope.allBranches || scope.branchIds.includes(x)` appears 60 times in 23 files, though `scopeIncludesBranch()` exists (`apps/api/src/auth/principal.ts:28`).
- 10 private permission helpers (`can`, `sees`) with different parameter orders: `billing.service.ts:81` (`permission, branchId?`), `booking.service.ts:48` (`branchId, permission`), `job-part.service.ts:40` (`branchId` only).
- UI pairs that are near copies: receivables and payables reports, job and part category pages, `QuoteCard.tsx`.

### Complexity (AUD-013)
- `JobService` (1,448 lines) holds check-in, inspection, photos, tasks, assignment, labour, QC, additions, promise dates, notes and delivery.
- Server-action files `wash-actions.ts` and `workshop-actions.ts` (~600 lines each) mix many unrelated forms.
- The browser suite is a single 3,195-line script.

### Consistency
- Formatting and naming are uniform. Inconsistency is in design: how permissions are checked (AUD-003), two runtime modes, two sign-in modes.

### Comments and documents
- Code comments mostly explain *why*, which is good.
- Documents are excessive: 41 files, 8,485 lines in `docs/`, plus a 1,713-line `STATUS.md` with stale "(not committed)" entries (AUD-026). Few people will read them, and they already drift from the code.

## What is good
- Validation at every API edge with shared zod schemas (`packages/validation`), reused by the web app.
- Money handled with `Decimal` end to end on the server.
- Errors are explicit and typed (`common/errors.ts`), never swallowed.
- Generated, typed API client; no hand-written fetch wrappers except for binary files.

## Recommendations (in order)
1. Central authorisation helper plus a lint rule banning inline branch checks (M).
2. Split `JobService` and the two large server-action files (M).
3. Split `scripts/e2e-web.mjs` per module with shared fixtures (M).
4. Shared aging-report and category-manager components (S).
5. Add `jscpd` and an ESLint `max-lines` rule (e.g. 600) to CI, so growth is visible (S).
6. Cut `STATUS.md` to a one-page current state (S).
