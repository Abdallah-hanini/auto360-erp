# Findings register

Audit of `Abdallah-hanini/auto360-erp` at commit `7746133` (main, 2026-12-08), carried out on 2026-12-10. Read-only: no application code, configuration or data was changed.

**Correction (2026-12-10):** AUD-003 first counted 97 of 133 write routes. The route-rule test added in the phase 1 fixes found two more `@Post()` routes without a path (job and part categories), so the correct figure is 99 of 135.

**How to read this:** "Confirmed" means the defect was seen in code, configuration, test output or the live configuration. "Risk" means a weakness with no observed failure yet. "Not Verified" means the evidence was not enough to decide either way.

Severity: CRITICAL, HIGH, MEDIUM, LOW, INFORMATIONAL (definitions in the audit brief). Effort: S ≤ 2 days, M ≤ 2 weeks, L > 2 weeks, for one experienced engineer.

| ID | Title | Severity | Category | Status |
|---|---|---|---|---|
| AUD-001 | Public, passwordless demo with write access runs on the production installation | HIGH (CRITICAL once real data is added) | Security | Confirmed |
| AUD-002 | No human code review: whole system AI-authored and merged without review | HIGH | Process / Maintainability | Confirmed |
| AUD-003 | Write authorisation sits in services behind read-level route guards, with ~7 helper variants | HIGH | Security / Architecture | Confirmed (design); completeness Not Verified |
| AUD-004 | Rate limiting is in process memory and does not work on the serverless deployment | HIGH | Security | Confirmed |
| AUD-005 | Measured performance fails at 50–100 concurrent users; 500 and 1,000 never tested | HIGH | Performance | Confirmed (project's own measurement) |
| AUD-006 | Mandatory customer and manager mobile apps are placeholders | HIGH | Functionality | Confirmed |
| AUD-007 | Core ERP workflows incomplete (refunds, purchase orders, supplier returns, maker-checker, opening balances) | HIGH | Functionality | Confirmed |
| AUD-008 | No error monitoring, tracing or alerting | MEDIUM | Operations | Confirmed |
| AUD-009 | Cloud backup is Neon free-tier short history only; no off-site backup; cloud restore never rehearsed | MEDIUM | Operations | Confirmed (configuration); restore Not Verified |
| AUD-010 | CI tests a different runtime and sign-in mode from production | MEDIUM | Testing | Confirmed |
| AUD-011 | Branch-scope check copied 60 times in 23 files; shared helper unused | MEDIUM | Code quality | Confirmed |
| AUD-012 | Serialization/deadlock failures returned to users as 409, never retried | MEDIUM | Reliability | Confirmed |
| AUD-013 | Oversized files with many responsibilities | MEDIUM | Code quality | Confirmed |
| AUD-014 | Business rules implemented twice: PL/pgSQL triggers and TypeScript services | MEDIUM | Architecture | Confirmed |
| AUD-015 | Tenant isolation enforced only in application code (no row-level security) | MEDIUM | Security | Risk |
| AUD-016 | One-time owner set-up token still active in production; no owner account exists | MEDIUM | Security | Confirmed |
| AUD-017 | Intermittent React hydration error #418 still open | MEDIUM | Frontend | Confirmed (open defect) |
| AUD-018 | No test-coverage measurement | MEDIUM | Testing | Confirmed |
| AUD-019 | Car wash discount and offer approval depends on a workshop permission | MEDIUM | Architecture / Security | Confirmed |
| AUD-020 | Known dependency advisories (41 in production dependency tree) | LOW (deployed surface) | Security | Confirmed |
| AUD-021 | UI near-duplicate pages and components (~5% repeated lines) | LOW | Code quality | Confirmed |
| AUD-022 | Money arithmetic in browser code for display | LOW | Frontend | Confirmed |
| AUD-023 | Idempotent payment replay answers before the permission check | LOW | Security | Confirmed |
| AUD-024 | No route-level loading states (removed as a workaround) | LOW | Frontend | Confirmed |
| AUD-025 | Marketing "product film" code shipped inside the ERP web app | LOW | Architecture | Confirmed |
| AUD-026 | Documentation drift: STATUS.md is 1,713 lines and partly stale | LOW | Maintainability | Confirmed |
| AUD-027 | Preview deployments share production-scoped secrets and fail at start | LOW | Operations | Confirmed |
| AUD-028 | Database integrity design is strong | INFORMATIONAL | Database | Confirmed |
| AUD-029 | No SQL injection found; raw SQL is parameterised | INFORMATIONAL | Security | Confirmed |
| AUD-030 | Authentication design is sound | INFORMATIONAL | Security | Confirmed |
| AUD-031 | Code hygiene and automated checks are clean | INFORMATIONAL | Code quality | Confirmed |

---

## AUD-001 — Public, passwordless demo with write access runs on the production installation

- **Severity:** HIGH. It becomes CRITICAL the moment real business data is stored in this database.
- **Category:** Security
- **File:** Vercel project `auto360-api` settings `ENABLE_DEMO_MODE=true`, `DEMO_ALLOW_CHANGES=true`, `DEMO_USER_EMAILS` (13 accounts including a company administrator); `apps/api/src/demo/demo-token.ts:65` (`demoAllows`); `docs/DEMO_MODE.md`
- **Function/Component:** `AuthGuard.activateDemo`, `demoAllows`
- **Evidence:** Anyone who opens https://auto360-erp.vercel.app/en/sign-in can sign in, without a password, as listed users. That includes "Maya Rahman — Company administrator". With `DEMO_ALLOW_CHANGES=true` they can post invoices, payments, stock movements and journal entries. Users, roles, passwords and companies stay closed (tested in `apps/api/test/demo.int.test.ts`). The owner chose this on 2026-12-07 for a demonstration installation. The database currently holds only the demo company. But this is the same Vercel and Neon installation the owner has described as production, and posted journals cannot be deleted.
- **Business Impact:** Anyone on the internet can add permanent accounting entries. If real customers, invoices or prices are added to this installation, anyone could read and change them.
- **Technical Impact:** The security boundary depends on an environment flag and an e-mail list, not on separate infrastructure.
- **Recommended Fix:** Run the demo as a separate Vercel project and Neon project (or branch) with its own database. Set `ENABLE_DEMO_MODE=false` on the installation that will hold real data. Add a startup refusal when demo mode is on and the database holds any company not marked as sample data.
- **Estimated Effort:** S

## AUD-002 — No human code review

- **Severity:** HIGH
- **Category:** Process / Maintainability
- **File:** Git history; GitHub pull requests #2–#16
- **Function/Component:** Development process
- **Evidence:** 122 commits from 2026-11-25 to 2026-12-08. 108 carry an AI co-author trailer (80 "Claude Opus 5.5", 28 "Claude Sonnet 5.5"), and the author field is "Claude" on 78 and "Developer" on 28. The 8 pull requests checked all have **0 reviews**. PR #3 (+3,027 lines) merged the minute it was opened. PR #15 (+35,143, mostly the regenerated API contract) merged after 48 minutes. PR #14 (+30,302) merged after 10 hours. Roughly 93,000 lines of code plus 8,500 lines of Markdown were produced in 14 days. GitHub requires 2 status checks before merging. Whether a review is also required could not be read (the API answered 403), so that is Not Verified, but no review happened on any PR checked.
- **Business Impact:** Nobody but the AI tooling knows the code. Business rules (tax, posting, commissions) were never checked by a person who knows the business or the law.
- **Technical Impact:** Bugs that tests don't target go unnoticed. Design drift (see AUD-003, AUD-011, AUD-014) is not caught.
- **Recommended Fix:** Require at least one human approval on `main`, with CODEOWNERS for `apps/api/src/accounting`, `billing`, `inventory`, `iam`, `auth` and `prisma/migrations`. Keep pull requests small, about 500 hand-written lines or fewer. Have an accountant review the posting rules once.
- **Estimated Effort:** S to set up; ongoing cost per change

## AUD-003 — Write authorisation hidden in services behind read-level route guards

- **Severity:** HIGH
- **Category:** Security / Architecture
- **File:** `apps/api/src/**/**.controller.ts` (e.g. `carwash/carwash.controller.ts:147,155,170`); services `billing/billing.service.ts:81`, `carwash/booking.service.ts:48`, `carwash/materials.service.ts:40`, `carwash/wash-billing.service.ts:53`, `inventory/inventory.service.ts:47`, `purchasing/purchasing.service.ts:80`, `quotes/quote.service.ts:39`, `workshop/bay.service.ts:37`, `workshop/job-part.service.ts:40`, `workshop/labour.service.ts:38`
- **Function/Component:** `PermissionGuard`, per-service `can()`, `sees()`, `mustBill()`, `mustManageTax()`, `mustManageCompany()`, `canConfigure()`, `transition()`, `act()`
- **Evidence:** Of 135 write routes (POST/PUT/PATCH/DELETE), **99** declare only a read permission at route level: `workshop.job.read` ×52, `carwash.read` ×22, `org.company.read` ×9, `inventory.read` ×9, `purchasing.read` ×5. The real write permission is checked inside the service. A pattern scan found 32 write methods without an obvious check. A manual read of 6 of them found a check every time, under a different helper name. The parameter order of the `can()` helpers also differs between services (`permission, branchId` versus `branchId, permission`).
- **Business Impact:** One forgotten check in a future service method lets anyone with read access change data. Neither the type system nor the route guard would catch it.
- **Technical Impact:** Authorisation can't be audited by reading routes. The OpenAPI contract misstates what each route requires.
- **Recommended Fix:** Declare the write permission on the route (`@RequirePermission('carwash.order.manage')`). Keep service checks only for record-level rules (own order, branch, second person). Add a test that fails if a non-GET route declares only a `*.read` permission without an explicit exemption.
- **Estimated Effort:** M

## AUD-004 — Rate limiting does not work on the serverless deployment

- **Severity:** HIGH
- **Category:** Security
- **File:** `apps/api/src/common/rate-limit.ts:19,26`; `apps/api/src/bootstrap.ts:29`
- **Function/Component:** `rateLimit()`
- **Evidence:** The code comment says "Fixed one-minute windows in memory (one API process per shop PC, so no shared store is needed)". Production runs on Vercel serverless functions. Each instance has its own memory, and instances start and stop freely, so the limit applies per instance, not per caller. Password and code lockout is stored in the database, so sign-in brute force is still limited.
- **Business Impact:** Expensive endpoints (reports, exports, search) can be called without effective limits, raising database load and Vercel usage.
- **Technical Impact:** Rate limiting is a control that looks present but has no effect in the deployed configuration.
- **Recommended Fix:** Use a shared store (e.g. Upstash Redis or a Postgres counter) when `API_RUNTIME=serverless`, or Vercel's firewall rate-limit rules. Add an integration test across two app instances.
- **Estimated Effort:** S–M

## AUD-005 — Fails performance targets at 50–100 concurrent users

- **Severity:** HIGH
- **Category:** Performance
- **File:** `docs/PERFORMANCE.md:35–41`
- **Function/Component:** API under load
- **Evidence:** The project's own load test on one machine with a local PostgreSQL: at 50 users, p95 was 6,996 ms with 0 errors; at 100 users, p95 was 13,063 ms with 4 errors ("Unable to start a transaction", connection saturation). The general ledger report misses its p95 target even without load. Nothing was measured on the production stack (Vercel functions and Neon free tier). 500 and 1,000 users were never tested.
- **Business Impact:** Slow screens at shift changes or month-end. With more than a few dozen simultaneous users, people see errors.
- **Technical Impact:** Connection pool exhaustion; reports aggregate on every request without pre-computation.
- **Recommended Fix:** See `PERFORMANCE_SCALABILITY_AUDIT.md`: load-test the deployed stack, size the Neon compute and pooler, pre-aggregate ledger balances, add pagination limits and caching for reports.
- **Estimated Effort:** M–L

## AUD-006 — Mobile apps are placeholders

- **Severity:** HIGH
- **Category:** Functionality
- **File:** `apps/customer-mobile/src/HomeScreen.tsx:69`, `apps/manager-mobile/src/HomeScreen.tsx:39`, `packages/localization/src/messages/en.ts:19–20`
- **Function/Component:** `HomeScreen`
- **Evidence:** The manager app is 258 lines and the customer app 866 lines. Both show a health check and the notice "Foundation build (Phase 0). Business modules are not implemented yet; nothing here creates or changes records." `CLAUDE.md` makes both apps mandatory.
- **Business Impact:** Two of the three required products do not exist yet.
- **Technical Impact:** None today. Their dependency advisories add noise (AUD-020).
- **Recommended Fix:** Plan them as separate products with their own scope, or formally move them out of the charter.
- **Estimated Effort:** L (each)

## AUD-007 — Core ERP workflows incomplete

- **Severity:** HIGH
- **Category:** Functionality
- **File:** `apps/api/src/billing/billing.service.ts:600`; `STATUS.md` summary table; `docs/MOBILE_UX.md` "Not done"
- **Function/Component:** Billing, purchasing, accounting
- **Evidence:** Crediting an invoice that has payments throws "This invoice has payments; refunds are not supported yet". `STATUS.md` lists as not done: purchase orders, returns to suppliers, maker-checker approval (P1-12), opening balances (P1-13), and the manager app. Sales/POS, HR and expenses "do not exist in the product". Reopening a period is blocked until an approval workflow exists. The Phase 1 gate is "not yet claimed".
- **Business Impact:** A shop cannot refund a paid customer, return parts to a supplier, or start with its existing balances. These are day-one needs for a real business.
- **Technical Impact:** Workarounds will be made by hand in the ledger.
- **Recommended Fix:** Before go-live, build at minimum refunds, opening balances and supplier returns, each as one tested vertical slice.
- **Estimated Effort:** L

## AUD-008 — No error monitoring or alerting

- **Severity:** MEDIUM
- **Category:** Operations
- **File:** repository-wide (no Sentry, OpenTelemetry, Datadog or similar: 0 references)
- **Function/Component:** —
- **Evidence:** Errors only go to Vercel runtime logs, which the Hobby plan keeps for 1 hour (observed in this session). The live API had a configuration-failure cluster on a preview deployment that nobody was alerted about.
- **Business Impact:** Failures in production are found by users, not by the team.
- **Technical Impact:** No error history after one hour; no latency or error-rate tracking.
- **Recommended Fix:** Add an error tracker for both Next.js and NestJS, a log drain with retention, and an uptime check with alerting on `/api/v1/health/ready`.
- **Estimated Effort:** S

## AUD-009 — Cloud backup and restore not production grade

- **Severity:** MEDIUM
- **Category:** Operations
- **File:** `docs/CLOUD_MIGRATION_PLAN.md:23`, `docs/DATABASE_SETUP.md:7`, `docs/ROLLBACK.md:9`
- **Function/Component:** —
- **Evidence:** The cloud database relies on Neon's free-plan point-in-time history ("6 h history on free plan"), with an "optional daily export" that is not automated. `deploy/backup/` covers only the Docker shop-PC installation. No cloud restore test is recorded.
- **Business Impact:** Data lost beyond the retention window, or by a logical mistake noticed late, cannot be recovered.
- **Technical Impact:** Recovery point and recovery time objectives are undefined.
- **Recommended Fix:** Paid Neon plan with 7–30 days of history, plus an automated daily `pg_dump` to separate storage. Hold a quarterly restore drill and record it.
- **Estimated Effort:** S

## AUD-010 — CI tests a different runtime and sign-in from production

- **Severity:** MEDIUM
- **Category:** Testing
- **File:** `.github/workflows/ci.yml:68–82`
- **Function/Component:** CI `verify` job
- **Evidence:** The end-to-end step is "Web end-to-end (sign-in through dev Keycloak, all screens)" against a long-running API with Redis. Production uses `AUTH_MODE=builtin` and `API_RUNTIME=serverless`, without Redis or a worker. The built-in and serverless paths have integration tests (`sign-in.int.test.ts`, `serverless.int.test.ts`), and a manual browser run passed 70/70 in built-in mode on 2026-12-08, but CI never runs that combination end to end.
- **Business Impact:** A change can pass CI and break the live site.
- **Technical Impact:** Two runtime modes and two sign-in modes double the configurations to keep working.
- **Recommended Fix:** Add a CI job running the browser suite with `E2E_AUTH=builtin` and the API in serverless mode. Over time, drop the runtime mode that is not used.
- **Estimated Effort:** S

## AUD-011 — Branch-scope check copied 60 times

- **Severity:** MEDIUM
- **Category:** Code quality
- **File:** 23 service files; helper `apps/api/src/auth/principal.ts:28` (`scopeIncludesBranch`) used in only 1 service
- **Function/Component:** `scope.allBranches || scope.branchIds.includes(...)`
- **Evidence:** 60 inline copies of the same condition; 10 private `can()`/`sees()` re-definitions.
- **Business Impact:** A future change to branch rules (e.g. regional managers) must be made in 60 places.
- **Technical Impact:** Inconsistent signatures make mistakes likely (see AUD-003).
- **Recommended Fix:** One `BranchPolicy` service used everywhere. Add a lint rule banning direct `branchIds.includes`.
- **Estimated Effort:** M

## AUD-012 — Concurrency conflicts surface as user errors

- **Severity:** MEDIUM
- **Category:** Reliability
- **File:** `apps/api/src/common/problem-details.filter.ts:43–44`
- **Function/Component:** `fromDatabase()`
- **Evidence:** Serialization failures and deadlocks (40001, 40P01) are mapped to 409 "Concurrent update; retry the request". No service retries them; 15 transactions use REPEATABLE READ.
- **Business Impact:** Under load, users see "retry" errors at the counter.
- **Technical Impact:** Error rate rises with concurrency (see AUD-005).
- **Recommended Fix:** Wrap REPEATABLE READ transactions in a bounded retry (3 attempts, jittered backoff) at the service layer.
- **Estimated Effort:** S

## AUD-013 — Oversized files

- **Severity:** MEDIUM
- **Category:** Code quality
- **File:** `apps/api/src/workshop/job.service.ts` (1,448 lines; one class handles check-in, inspection, photos, tasks, assignment, QC, additions, delivery, notes); `apps/web-erp/src/app/[locale]/c/[companyId]/jobs/[jobId]/page.tsx` (720); `scripts/e2e-web.mjs` (3,195 lines, every browser test in one file); `apps/web-erp/src/app/[locale]/c/[companyId]/wash-actions.ts` (609) and `workshop-actions.ts` (608)
- **Function/Component:** `JobService`, job page, browser suite
- **Evidence:** Line counts above.
- **Business Impact:** Slower, riskier changes to the workshop, the core module.
- **Technical Impact:** Single Responsibility Principle broken; merge conflicts; hard to test in isolation.
- **Recommended Fix:** Split `JobService` by lifecycle stage. Split the browser suite into one file per module with a shared fixture.
- **Estimated Effort:** M

## AUD-014 — Business rules implemented twice

- **Severity:** MEDIUM
- **Category:** Architecture
- **File:** `apps/api/prisma/migrations/*/migration.sql` (67 triggers, 59 functions) and the matching services
- **Function/Component:** e.g. `wash_order_guard`, `payment_guard`, `job_card_delivery_paid`, `stock_guard`
- **Evidence:** Status transitions, payment rules and stock rules are checked in TypeScript and again in PL/pgSQL. The database is the final safeguard, which matches the charter, but every rule change needs a new migration that redefines functions, and the two copies can drift. `job_part_reservation` is defined in two migrations.
- **Business Impact:** Changing a business rule takes longer and is riskier.
- **Technical Impact:** PL/pgSQL is only tested indirectly through integration tests; there are no unit tests of triggers.
- **Recommended Fix:** Keep database triggers for invariants (balanced journals, immutability, no negative stock, tenant consistency). Move workflow rules (status sequences, who may approve) to the services only. Add direct SQL tests for the remaining triggers.
- **Estimated Effort:** M–L

## AUD-015 — Tenant isolation only in application code

- **Severity:** MEDIUM (Risk)
- **Category:** Security
- **File:** Prisma schema; migrations (0 `ROW LEVEL SECURITY`)
- **Function/Component:** Every query
- **Evidence:** Every query must include `companyId`. 86 foreign keys include `company_id`, which stops one company's records from pointing at another's. No database-level policy stops a query that forgets the filter. No missing filter was found in the parts read.
- **Business Impact:** One missing filter would leak another company's data. Low today with one company; high with several clients.
- **Technical Impact:** Depends on every developer, or every AI generation, remembering.
- **Recommended Fix:** PostgreSQL row-level security keyed on a per-transaction `app.company_id`, or at minimum a Prisma extension that adds the tenant filter automatically.
- **Estimated Effort:** M–L

## AUD-016 — Owner set-up token still active, no owner account

- **Severity:** MEDIUM
- **Category:** Security
- **File:** Vercel `auto360-api` setting `AUTH_SETUP_TOKEN` (targets production and preview); `packages/validation/src/env.ts:61` ("remove after use")
- **Function/Component:** `POST /api/v1/auth/setup`
- **Evidence:** No platform administrator exists in the live database (checked 2026-12-08), so the endpoint is open to whoever holds the token.
- **Business Impact:** Anyone who obtains the token can create the first platform administrator.
- **Technical Impact:** —
- **Recommended Fix:** Create the owner account now, then delete `AUTH_SETUP_TOKEN` from Vercel.
- **Estimated Effort:** S

## AUD-017 — Hydration error #418 still open

- **Severity:** MEDIUM
- **Category:** Frontend
- **File:** `STATUS.md:112–121`; CI step "Keep hydration error evidence"
- **Function/Component:** Next.js pages (audit log page among others)
- **Evidence:** "Likely cause of hydration error #418 removed (not proven)". CI once failed with React #418 (55/56).
- **Business Impact:** Occasional broken page state; flaky CI erodes trust in the tests.
- **Technical Impact:** Flaky test signal.
- **Recommended Fix:** Reproduce with stable dates, time zones and locales on server and client; fix the root cause; make CI fail with the captured diff.
- **Estimated Effort:** S–M

## AUD-018 — No coverage measurement

- **Severity:** MEDIUM
- **Category:** Testing
- **File:** Jest configs (no `collectCoverage`); CI
- **Function/Component:** —
- **Evidence:** No coverage tool is configured, so the share of code tested is unknown. **Coverage: Not Verified.**
- **Business Impact:** Untested financial paths are invisible.
- **Technical Impact:** —
- **Recommended Fix:** Turn on coverage for unit and integration runs; set floors for `accounting`, `billing`, `inventory` and `iam`.
- **Estimated Effort:** S

## AUD-019 — Car wash approvals depend on a workshop permission

- **Severity:** MEDIUM
- **Category:** Architecture / Security
- **File:** `apps/api/src/carwash/offer.service.ts:47`
- **Function/Component:** offer and discount approval
- **Evidence:** `pricing: wide('workshop.pricing.manage')`. A car wash manager must hold a workshop permission to approve car wash pricing.
- **Business Impact:** Either the car wash manager also gets workshop pricing rights, or only the owner can approve car wash offers.
- **Technical Impact:** Cross-module coupling of permissions.
- **Recommended Fix:** Add `carwash.pricing.approve`.
- **Estimated Effort:** S

## AUD-020 — Dependency advisories

- **Severity:** LOW for the deployed surface (HIGH counts in tooling)
- **Category:** Security
- **File:** `pnpm-lock.yaml`
- **Function/Component:** —
- **Evidence:** `pnpm audit --prod` (2026-12-10): 41 advisories (1 low, 12 moderate, 28 high). The high ones are in `decode-uri-component`, `image-size`, `postcss`, `tar` (all via the Expo mobile toolchain, not deployed) and `unzipper` (via `exceljs` in the API). `unzipper` is reached only by reading xlsx files; the API only writes them (`xlsx.load` appears only in `exports/writers.test.ts`). `uuid` (moderate) in the API.
- **Business Impact:** Low today.
- **Technical Impact:** Noise hides future real advisories.
- **Recommended Fix:** Upgrade Expo; pin `exceljs` past the advisory or replace it; run `pnpm audit --prod --audit-level high` in CI per deployed app.
- **Estimated Effort:** S

## AUD-021 — UI near-duplicates

- **Severity:** LOW
- **Category:** Code quality
- **File:** e.g. `reports/receivables/page.tsx` and `reports/payables/page.tsx` (76 repeated lines each); `jobs/categories/page.tsx` and `parts/categories/page.tsx` (74 each); `components/workshop/QuoteCard.tsx` (123)
- **Function/Component:** report and category pages
- **Evidence:** An 8-line sliding-window scan found 2,533 of 47,126 non-trivial lines (5.4%) inside repeated blocks.
- **Business Impact:** Fixes applied to one copy are missed in the other.
- **Technical Impact:** Moderate duplication.
- **Recommended Fix:** Generic aging-report and category-manager components.
- **Estimated Effort:** S

## AUD-022 — Money arithmetic in browser code

- **Severity:** LOW
- **Category:** Frontend
- **File:** `apps/web-erp/src/app/[locale]/c/[companyId]/car-wash/orders/[orderId]/invoice/page.tsx:58`; `apps/web-erp/src/components/carwash/WashOrderForm.tsx:23`
- **Function/Component:** printed wash invoice, order form preview
- **Evidence:** Paid total and preview total are summed with `Math.round(Number(x) * 100)`. Display only: the server recomputes and never trusts these figures.
- **Business Impact:** A display mismatch is possible for very large amounts; ledger amounts are unaffected.
- **Technical Impact:** Duplicate money logic in the client.
- **Recommended Fix:** Let the API return paid and outstanding totals; display only.
- **Estimated Effort:** S

## AUD-023 — Payment replay answers before the permission check

- **Severity:** LOW
- **Category:** Security
- **File:** `apps/api/src/billing/billing.service.ts:560–573` (`recordPayment` → `repeatedPayment` at line 467)
- **Function/Component:** `recordPayment`
- **Evidence:** If the idempotency key matches an existing payment, the method returns the job's billing view before the billing permission (`mustBill`) is checked. The caller still needs `workshop.job.read` and company and branch scope. That route only declares `workshop.job.read`.
- **Business Impact:** A user with read access who knows a payment's idempotency key gets the billing view. Low.
- **Technical Impact:** Ordering of checks.
- **Recommended Fix:** Check the permission first.
- **Estimated Effort:** S

## AUD-024 — No route-level loading states

- **Severity:** LOW
- **Category:** Frontend
- **File:** git `cb7f879` "Remove the company loading.tsx again: it breaks browser tests in CI"
- **Function/Component:** Next.js app router
- **Evidence:** `loading.tsx`: 0 files. It was removed twice because it broke redirects and tests, rather than fixing the cause.
- **Business Impact:** Slow pages show no progress (a top progress bar exists).
- **Technical Impact:** Framework issue worked around rather than solved.
- **Recommended Fix:** Use `Suspense` boundaries around slow sections instead of route-level loading files.
- **Estimated Effort:** S

## AUD-025 — Marketing code inside the ERP app

- **Severity:** LOW
- **Category:** Architecture
- **File:** `apps/web-erp/src/campaign/` (9 files, 1,920 lines); `apps/web-erp/src/app/[locale]/experience/`; root `marketing/`
- **Function/Component:** product film
- **Evidence:** An interactive marketing film is built and deployed with the ERP.
- **Business Impact:** Larger surface and build time for a business system.
- **Technical Impact:** Scope creep in the production bundle.
- **Recommended Fix:** Move it to a separate marketing site.
- **Estimated Effort:** S

## AUD-026 — Documentation drift

- **Severity:** LOW
- **Category:** Maintainability
- **File:** `STATUS.md` (1,713 lines; lines 36, 45, 53, 59 say "(not committed)" for work merged in PR #14/#15); 41 documents in `docs/` (8,485 lines)
- **Function/Component:** —
- **Evidence:** As above.
- **Business Impact:** The owner cannot rely on the status file to know what is live.
- **Technical Impact:** Volume exceeds what a person reads.
- **Recommended Fix:** Keep `STATUS.md` to the current state (one page); move history to release notes.
- **Estimated Effort:** S

## AUD-027 — Preview deployment hygiene

- **Severity:** LOW
- **Category:** Operations
- **File:** Vercel `auto360-api` settings (`AUTH_SETUP_TOKEN`, `CRON_SECRET` target preview and production; `DATABASE_URL` production only)
- **Function/Component:** —
- **Evidence:** Runtime errors 2026-12-05 to 2026-12-07 show preview deployments failing at start with `EnvValidationError` (missing `DATABASE_URL`, example-text secrets).
- **Business Impact:** Pull-request previews of the API do not work, so changes are not tested in the cloud before merge.
- **Technical Impact:** Production-scoped secrets shared with previews.
- **Recommended Fix:** Give previews a Neon branch database and their own secrets, or turn API previews off.
- **Estimated Effort:** S

## AUD-028 — Database integrity design is strong (positive)

- **Severity:** INFORMATIONAL
- **Category:** Database
- **Evidence:** 76 tables in separate schemas; 221 CHECK constraints; 104 unique constraints; 197 indexes; 2 EXCLUDE constraints (no overlapping bookings or stations); deferrable constraint triggers for balanced journals; immutability triggers on journals, journal lines, payments, invoice lines, stock movements and the audit log, including TRUNCATE; 86 foreign keys include `company_id`; `Decimal` for money (no `Float` columns); 0 table or column drops in 41 migrations; 45 optimistic version checks; 29 `FOR UPDATE` locks; idempotency keys on money operations.

## AUD-029 — No SQL injection found (positive)

- **Severity:** INFORMATIONAL
- **Category:** Security
- **Evidence:** 92 raw SQL calls all use Prisma tagged templates; 0 `queryRawUnsafe`. `Prisma.raw` (15 uses) wraps only constant column names written in code.

## AUD-030 — Authentication design is sound (positive)

- **Severity:** INFORMATIONAL
- **Category:** Security
- **Evidence:** Built-in sign-in: scrypt password hashes, required authenticator (TOTP) enrolment, AES-GCM-encrypted TOTP secrets, JWT algorithm pinned to HS256 with issuer and audience checks, rotating hashed refresh tokens with reuse detection, database lockout. Uploads re-encoded with `sharp` and pixel limits (`settings/logo.ts:13–20`). Session cookie is httpOnly; sign-out checks Origin (browser test).

## AUD-031 — Code hygiene is clean (positive)

- **Severity:** INFORMATIONAL
- **Category:** Code quality
- **Evidence:** 2026-12-10: `pnpm lint`, `pnpm typecheck` and `pnpm format` pass. 382 unit tests pass. 0 `TODO`/`FIXME`, 0 `@ts-ignore`, 0 `console.log`, effectively 0 `any` in source. 1 empty catch (inline theme script, intentional). On 2026-12-08, on code identical to this commit: 366/366 API integration tests and 70/70 browser tests passed. Not re-run in this audit, because the database container was not running.
