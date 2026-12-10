# Performance and scalability audit

**Score: 40 / 100**

## Evidence available
The only load measurement is the project's own (`docs/PERFORMANCE.md`): one machine, local PostgreSQL in Docker, before the move to Vercel and Neon.

| Users | Errors | p95 latency |
|---:|---|---:|
| 10 | 0 of 351 | 1,699 ms |
| 50 | 0 of 651 | 6,996 ms |
| 100 | 4 of 811 ("Unable to start a transaction") | 13,063 ms |

The same document says: "No claim of support for 50 or 100 concurrent users". The general ledger report misses its p95 target even without load (546/638 ms).

## Answers for the requested loads

| Load | Verdict |
|---|---|
| 100 concurrent users | **Not supported** on the measured setup (13 s p95, errors) |
| 500 concurrent users | **Not Verified**, never tested; expected to fail without changes |
| 1,000 concurrent users | **Not Verified**, never tested; expected to fail without changes |
| Production stack (Vercel + Neon free) | **Not Verified**, never load-tested |
| Large datasets / many branches / complex reports | **Not Verified**. Reports aggregate journal lines on every request, so cost grows with history |

## Bottlenecks identified in code and configuration
1. **Connection pool exhaustion** at 100 users (measured). On Vercel each function instance opens its own Prisma connections through Neon's pooler. The free compute size limits concurrency further.
2. **Reports compute from raw ledger lines** in REPEATABLE READ transactions (`reporting/*.service.ts`); there are no maintained balance tables.
3. **Repeated permission queries.** `authz.grants()` is called in the guard and again in services (40 calls), so 2–3 role queries per write request.
4. **Inline background work** in serverless mode: outbox dispatch, exports and alert checks run inside user requests (`serverless.ts:10–11`).
5. **No retry on conflicts** (AUD-012). Under contention this becomes visible errors rather than short delays.
6. **Cold starts.** A NestJS app with 28 controllers boots on each new serverless instance. The cold-start time is **Not Verified**; one health check took 199 ms of database latency after deploy.
7. **Caching.** In serverless mode only an alerts cache, with no Redis. Report results are not cached.
8. **Frontend bundle size:** **Not Verified** (no analysis tool configured).
9. **Pagination:** present on lists (34 uses of cursor or `take` in services); export and report endpoints return full result sets.

## Recommendations
1. Load-test the deployed stack with k6 or Artillery at 50, 100 and 250 users for the 10 most used endpoints; record the results (S).
2. Size Neon (paid compute and pooler); set Prisma `connection_limit` per function deliberately (S).
3. Maintained balance tables per account, period and branch, updated in the posting transaction, so reports read balances instead of lines (M).
4. Cache grants per request (S); retry conflicts (S).
5. Move exports to a queue or scheduled function in the cloud (M).
6. Add performance budgets to CI: p95 on seeded data for key endpoints (M).
