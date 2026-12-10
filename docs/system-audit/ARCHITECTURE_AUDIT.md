# Architecture audit

**Score: 68 / 100**

## Inventory

| Part | Technology | Size | State |
|---|---|---|---|
| `apps/api` | NestJS 11, Prisma 6, PostgreSQL 16 | 220 files, 31,452 lines; 28 controllers, 230 routes, 41 services | Working |
| `apps/api/prisma` | Prisma schema + 41 hand-reviewed SQL migrations | 76 tables in 10 schemas (accounting, carwash, crm, iam, inventory, org, platform, purchasing, reporting, workshop) | Working |
| `apps/web-erp` | Next.js 15 app router, Tailwind 4, server actions | 251 files, 33,385 lines; 82 pages, 79 server actions, 46 client components | Working |
| `apps/worker` | BullMQ worker (outbox, exports) | 213 lines | Used only in the shop-PC runtime; not in the cloud |
| `apps/customer-mobile`, `apps/manager-mobile` | Expo / React Native | 866 and 258 lines | Placeholders (AUD-006) |
| `packages/*` | contracts (OpenAPI → TS), api-client, validation (zod, permissions), localization (en/ar), design-tokens, web-ui, mobile-ui, config | 8,474 lines | `web-ui` holds a single component (`StatusBadge`); the real web components live in `apps/web-erp/src/components` |
| Deployment | Vercel (2 projects, serverless), Neon PostgreSQL; alternative Docker Compose stack for a shop PC with Keycloak, Redis, Caddy | — | Cloud live; Docker path tested in CI |

## Strengths

- **Modular monolith** with one NestJS module per business area and database schemas that mirror those modules. This is the right shape for an ERP of this size.
- **PostgreSQL as the source of truth**, enforced by the database itself (constraints, triggers, immutability), as the project charter requires.
- **Contract first:** the API produces OpenAPI and the web app uses a generated typed client. CI fails if the contract drifts (`contracts:check`).
- **Server-side authorisation by company and branch** on every request, with permissions loaded from the database each time. Deny-by-default: a route without an access rule is refused (`authz/permission.guard.ts`).
- **Cross-cutting concerns** are centralised for errors (RFC 7807 filter), auditing (`platform/audit.ts`), document numbering, the outbox and idempotency.

## Weaknesses

1. **Authorisation is not one layer** (AUD-003, AUD-011). The route guard checks a read permission. Services re-load grants and check write permissions through 7+ differently named helpers. Branch scope is checked inline 60 times. Authorisation is the most important concern in a multi-branch ERP, and it is the least centralised.
2. **Two of everything.** Two runtimes (`API_RUNTIME=server` with Redis and a worker, `serverless` without) and two sign-in systems (Keycloak OIDC, built-in), each with its own code paths, configuration and documents. Only one combination runs in production; CI tests the other (AUD-010).
3. **Rules in two places** (AUD-014). Workflow rules are written in TypeScript and again in 59 PL/pgSQL functions.
4. **Oversized units** (AUD-013). `JobService` holds the whole workshop lifecycle.
5. **Cross-module coupling.** Car wash approvals need a workshop permission (AUD-019). Car wash invoices reuse `workshop.invoice` with a source column, which is reasonable, but the workshop schema now also owns car wash billing.
6. **Product scope mixed in.** A marketing film ships inside the ERP (AUD-025).

## SOLID / DRY / Clean Code

| Principle | Assessment |
|---|---|
| Single Responsibility | Broken in `JobService`, large page files, server-action files of ~600 lines |
| Open/Closed | Permission catalog and role templates are data-driven (good); adding a module means editing many guards (weak) |
| Liskov / Interface Segregation | Little inheritance; not applicable |
| Dependency Inversion / DI | Nest DI used throughout; identity provisioner behind an interface (`iam/identity-provisioner.ts`) |
| DRY | Violated for authorisation and some UI pages (AUD-011, AUD-021) |

## Is it suitable for a commercial ERP?

**As a foundation, yes. As delivered, no.** The structure scales to more modules. Before more modules are added, authorisation and tenancy need a central design.

## Recommended target architecture

1. **Policy layer:** one `AccessPolicy` service that answers `can(principal, action, resource)`, including branch and record rules. Routes declare the action; services call the policy for record-level checks only. A CI test lists every write route and its declared action.
2. **Tenancy:** PostgreSQL row-level security on `company_id`, set per transaction from the principal; a Prisma extension that sets it.
3. **One runtime:** pick serverless (cloud) or long-running (shop PC) as primary, and keep the other only if a customer needs it, with its own CI job.
4. **Rules:** database for invariants, services for workflows; document which rule lives where.
5. **Read models for reporting:** maintained balances per account, period and branch (updated in the posting transaction), so reports stop aggregating the whole ledger.
6. **Split `JobService`** into check-in, execution (tasks, labour, QC) and delivery services sharing a `JobRepository`.
