# Recommended refactoring roadmap

Effort is for one senior engineer who reviews every change (AI-assisted or not), in engineer-weeks (ew). These are estimates from the findings, not measurements. Phases 1 and 5 can start in parallel.

## Phase 1 — Critical security and data integrity (before any real data)
**Priority:** P0 · **Effort:** 2–3 ew · **Depends on:** nothing

| Task | Finding | Effort |
|---|---|---|
| Separate the demo into its own Vercel and Neon projects; `ENABLE_DEMO_MODE=false` on production; startup refusal if demo mode meets non-sample companies | AUD-001 | 2 d |
| Create the owner account; delete `AUTH_SETUP_TOKEN`; separate preview secrets | AUD-016, AUD-027 | 0.5 d |
| Declare write permissions on all 99 routes; CI test that fails when a write route declares only `*.read` | AUD-003 | 5 d |
| Shared-store rate limiting for serverless (or Vercel firewall rules) | AUD-004 | 2 d |
| Paid Neon plan (≥ 7 days of history), daily off-site `pg_dump`, one recorded restore drill | AUD-009 | 2 d |
| Error tracking for web and API; uptime alert on `/api/v1/health/ready`; log drain | AUD-008 | 1 d |
| Check the permission before the payment replay | AUD-023 | 0.5 d |
| Accountant review of posting accounts, tax and invoice rules | AUD-002 | external |

**Expected outcome:** the live system can safely hold real data.
**Acceptance criteria:**
- the demo installation is unreachable from production;
- no setup token is set;
- a CI test lists 0 write routes with read-only declarations;
- 300 requests per minute from one caller are limited across instances;
- a restore from yesterday's dump is recorded;
- errors appear in the tracker within a minute.

## Phase 2 — Architecture and structure
**Priority:** P1 · **Effort:** 4–6 ew · **Depends on:** phase 1 (AUD-003 done)

| Task | Finding | Effort |
|---|---|---|
| Central `AccessPolicy` (branch and record rules); replace the 60 inline checks and 10 helpers; lint rule banning inline checks | AUD-011 | 1.5 ew |
| Row-level security on `company_id` (or a Prisma tenant extension) | AUD-015 | 1.5 ew |
| Split `JobService` into check-in, execution and delivery; split the large server-action files | AUD-013 | 1 ew |
| Decide the primary runtime and sign-in; retire or isolate the other | AUD-010 | 0.5 ew |
| `carwash.pricing.approve` permission | AUD-019 | 1 d |
| Move the marketing film out of the ERP app; reduce `STATUS.md` to the current state | AUD-025, AUD-026 | 1 d |

**Expected outcome:** one place to read and change who may do what.
**Acceptance criteria:**
- `git grep "branchIds.includes"` returns only the policy;
- a query without a tenant returns no rows (row-level security test);
- no source file over 600 lines.

## Phase 3 — Backend and database
**Priority:** P1 · **Effort:** 5–8 ew · **Depends on:** phase 2

| Task | Finding | Effort |
|---|---|---|
| Refunds, opening balances, supplier returns, purchase orders, maker-checker for restricted actions | AUD-007 | 4–6 ew |
| Bounded retry for conflict errors; cache grants per request | AUD-012 | 2 d |
| Keep invariants in triggers; move workflow state machines to services; direct SQL tests for triggers | AUD-014 | 1–2 ew |
| Maintained balance tables for the ledger and stock valuation | AUD-005 | 1 ew |

**Expected outcome:** day-one business workflows exist, and reports don't slow down as history grows.
**Acceptance criteria:**
- refund and opening-balance flows reconcile to the ledger in integration tests;
- the general ledger report has p95 under 300 ms on one year of demo data.

## Phase 4 — Frontend quality and user experience
**Priority:** P2 · **Effort:** 2–3 ew · **Depends on:** phase 3 for new screens

| Task | Finding | Effort |
|---|---|---|
| Root-cause fix for hydration error #418 | AUD-017 | 3 d |
| `Suspense` boundaries and skeletons for reports and the dashboard | AUD-024 | 2 d |
| Split the job card page; shared aging-report and category components | AUD-013, AUD-021 | 1 ew |
| Totals from the API instead of browser arithmetic | AUD-022 | 1 d |
| Bundle analysis and budget | — | 1 d |

**Acceptance criteria:**
- 20 consecutive green CI runs with no #418;
- no page component over 400 lines;
- the bundle budget is enforced in CI.

## Phase 5 — Automated testing and CI/CD
**Priority:** P1 (start with phase 1) · **Effort:** 2–3 ew

| Task | Finding | Effort |
|---|---|---|
| Required human review plus CODEOWNERS for accounting, billing, inventory, iam, auth, migrations | AUD-002 | 0.5 d |
| CI job: browser suite with built-in sign-in and the serverless API | AUD-010 | 2 d |
| Coverage with floors per critical module | AUD-018 | 1 d |
| Split the browser suite per module with independent fixtures | AUD-013 | 1 ew |
| Dependency audit per deployed app, failing on high; Expo upgrade | AUD-020 | 1 d |
| Staging environment with a Neon branch per preview | AUD-027 | 2 d |

**Acceptance criteria:**
- `main` cannot merge without one approval;
- coverage is reported on every PR;
- the production configuration is tested in CI;
- 0 high advisories in deployed apps.

## Phase 6 — Performance, scalability and monitoring
**Priority:** P2 · **Effort:** 3–4 ew · **Depends on:** phases 1 and 3

| Task | Finding | Effort |
|---|---|---|
| Load test of the deployed stack (k6) at 50, 100 and 250 users; publish results | AUD-005 | 3 d |
| Neon compute and pooler sizing; Prisma connection limits per function | AUD-005 | 2 d |
| Exports and alert sweeps to scheduled or queued functions, out of user requests | AUD-005 | 1 ew |
| Dashboards: p95 per endpoint, error rate, database connections | AUD-008 | 2 d |

**Acceptance criteria:**
- at 100 concurrent users, p95 under 1 s for list and detail endpoints and under 2 s for reports, with 0 errors;
- results stored in `docs/PERFORMANCE.md`.

## Not in these phases
- Customer and manager mobile apps (AUD-006): separate projects of about 8–12 ew each for a first useful version.

## Total
Phases 1–6: about **18–27 engineer-weeks (4–6 months)** for one senior engineer, plus the accountant's review and the mobile apps.
