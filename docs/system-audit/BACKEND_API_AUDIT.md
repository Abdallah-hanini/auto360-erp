# Backend and API audit

**Score: 70 / 100**

## Inventory
- 28 controllers, **230 routes** under `/api/v1` (URI versioning).
- Access rules per route: `@RequirePermission` 199, `@ServiceChecked` 11, `@SelfService` 6, `@Public` 4 (+ sign-in routes), `@PlatformAdminOnly` 2. A route with no rule is refused (deny-by-default, `authz/permission.guard.ts`).
- 41 services; 132 `$transaction` blocks; 92 raw SQL queries (all parameterised).

## Good practice found

| Area | Evidence |
|---|---|
| Validation | zod schemas from `@erp/validation` through `ZodPipe` on every body; shared with the web app |
| Errors | RFC 7807 problem+json for every error (`common/problem-details.filter.ts`); database trigger messages starting `ERP:` become 422; unique violations become 409 |
| Transactions | Money and stock changes happen in one transaction with the journal posting; REPEATABLE READ for reports (15) |
| Concurrency | Optimistic `version` checks (45), `SELECT … FOR UPDATE` (29), advisory locks (5), idempotency keys on payments and orders (52 uses) |
| Audit | `writeAudit()` inside the same transaction as the change; the audit table is immutable in the database |
| Pagination | Cursor or limit pagination on lists (jobs, customers, journals, audit) |
| Versioning | `/api/v1` prefix |
| Logging | Pino JSON logs with request id; secrets redacted in audit payloads (`platform/audit.ts`) |
| Rate limiting | Exists, but works per process only (AUD-004) |

## Problems

1. **Authorisation design** (AUD-003). 97 of 133 write routes declare only a read permission. The write permission is checked in services through about 7 helper styles. Six flagged methods were read and all had a check, but completeness across all 97 is **Not Verified** without a full manual review or a test.
2. **Grants loaded repeatedly.** `authz.grants()` is called 40 times inside services, in addition to the guard, so an action can read the user's roles from the database 2–3 times. This costs performance under load.
3. **No retry on serialization conflicts** (AUD-012).
4. **Check order in payment replay** (AUD-023).
5. **Incomplete workflows** (AUD-007). Refunds throw "not supported yet" (`billing.service.ts:600`); no purchase orders, supplier returns, opening balances or maker-checker.
6. **Two runtimes.** In serverless mode the outbox, exports and alert sweeps run inline in requests (`serverless.ts:10–11`), which lengthens request time. The worker exists but isn't deployed in the cloud.
7. **Very large services** (`job.service.ts` 1,448 lines; AUD-013).

## Consistency of business rules across modules
- Branch scope: same rule everywhere, but copied (AUD-011).
- Second-person rules ("no self-approval"): present for QC (workshop and car wash), discounts above the limit, and offers. Enforced in services and partly in triggers.
- Posting: every invoice, payment, stock movement and supplier bill posts a balanced journal in the same transaction. Integration tests reconcile reports to the ledger.

## Unused, duplicated or insecure endpoints
- No unused endpoint found. Every route is called by the web app or tests (not exhaustively verified).
- `GET /auth/demo/users` is public when demo mode is on, by design. It lists names and roles.
- `POST /auth/setup` is open to whoever holds the token while no owner exists (AUD-016).

## Recommendations
- Route-level write permissions plus a CI test (M).
- Cache grants per request (`req.grants`) (S).
- Bounded retry wrapper for REPEATABLE READ and serializable transactions (S).
- Refunds, opening balances, supplier returns (L).
- Split `JobService` (M).
