# API standards and revamp plan

The rules every endpoint of `apps/api` follows, what was found when the API was audited (228 routes
in 20 modules, 2026-12-06), and the phases that bring it all to the standard. The revamp is done in
phases; each phase is tested and leaves the clients working. Production is not changed until a phase
is merged.

## The standard

### 1. Contract (REST and OpenAPI)

- Resources are plural nouns under `/api/v1/companies/{companyId}/…`; state changes that are not a
  plain update are `POST …/actions` with a named action.
- Every route has a unique `operationId`, request and response types, and its error responses in the
  OpenAPI document; the clients are generated from it. Nothing is hand-typed on the client.
- Errors are `application/problem+json` (RFC 9457) with a request id.
- Lists are paged, with a stable order and a cursor or page number; no list is unbounded.
- Money is a string with fixed decimals; dates are ISO 8601; the company clock decides the day.
- A change that breaks a client gets a new version; additions do not.

### 2. Security

- Authentication is denied by default (a token is needed unless the route is marked `@Public()`).
- **Authorization is denied by default.** Every route declares how it is protected, one of:
  `@RequirePermission('x')`, `@PlatformAdminOnly()`, `@SelfService()` (the caller's own data),
  `@ServiceChecked('reason')` (the service decides from the caller's grants) or `@Public()`.
  A route that declares nothing answers 403, and an integration test lists any such route.
- Company, branch and ownership scope come from the database, never from the client.
- Input is validated with the shared Zod schema before use; totals and prices are never trusted.
- Another company's data answers 404, not 403. Rate limits per token and per address.
- Every state change writes an audit entry. Restricted approvals cannot be done by their creator.

### 3. Reliability

- Money and stock changes run in one database transaction with constraints as the last guard.
- Create and pay operations are idempotent (`idempotencyKey` or `Idempotency-Key`); repeating one
  returns the first result.
- Updates carry a `version`; a stale one answers 409.
- Posted journals and stock movements are never edited; they are reversed.

### 4. Performance and observability

- Every list has an index that serves its filter and order; no query inside a loop.
- Every request has a request id in the response and in the logs; slow queries and 5xx are logged.
- Health has a liveness and a readiness endpoint; readiness checks the database and both queues.

## Audit findings (2026-12-06)

| Area | Finding | Phase |
| --- | --- | --- |
| Security | A route with no `@RequirePermission` was let through the permission guard; 17 routes relied on checks inside their services without saying so. | 1 (done) |
| Security | No test listed the routes and how each is protected. | 1 (done) |
| Contract | 224 of 225 routes have an operation id and a response type; the daily cron route has neither. | 2 |
| Contract | Idempotency is by body key on some routes and by header on others. | 2 |
| Reliability | 108 write routes have no idempotency key in the request; most are updates guarded by `version`, but this has not been checked route by route. | 3 |
| Performance | Indexes and query counts have not been reviewed since the car wash tables were added. | 4 |

## Phases

1. **Access rules: done.** Deny by default, the three new markers, 17 routes declared, an
   integration test for the whole route list and a unit test for the guard.
2. **Contract.** One idempotency convention, response codes for create and action routes, documented
   error responses on every route, paging on every list, a contract check in CI that fails on a
   missing `operationId`, response type or error response.
3. **Reliability.** Route-by-route review of the 108 writes: which need an idempotency key, which a
   version, which a lock; tests for repeat and race on the money and stock routes.
4. **Performance and observability.** Query count and index review per list, slow-query log, a
   metrics endpoint, structured request logs with the user and company.

Not covered by any phase: payments providers, tax and costing decisions (they need the owner's
decision first, see the charter).

## Database and UI layers (2026-12-07)

Audit of the local database (76 tables, 203 check constraints, 72 immutability triggers; every table
has a primary key, no float or timezone-less columns, all money is `numeric` with a scale):

- 17 child tables had no index on a parent reference that screens and delete checks walk
  (`job_card.branch_id`, `job_card.customer_id`, `job_part.part_id`, `journal.fiscal_period_id`, …).
  Fixed by migration `20261218090000_foreign_key_indexes` (additive, indexes only). Drift check passes.
- Open: 40 tables have no `created_at` (mostly line and settings tables; the audit trail covers
  them), and 75 of 257 indexes show no scans on a development database, which says nothing about
  production; review against production statistics before dropping any.

UI audit of `apps/web-erp`: 82 pages, accessibility (axe, EN and AR) now also covers the 10 car wash
pages, and a shell-level loading state (`loading.tsx`) answers a click at once. Open: 33 inline
styles and 33 hard-coded hex colors outside print views, 5 `<img>` without `alt` to check, and only
one error boundary (company level).
