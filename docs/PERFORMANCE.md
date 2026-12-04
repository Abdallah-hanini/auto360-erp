# Performance report: first increment (API read performance), 2026-12-03

## How it was measured

- Windows 11 development PC, 12 logical CPUs. API (production mode), PostgreSQL 16 in Docker and the load generator all on this one machine, with the development stack and other containers also running. Treat differences under about 15 % as noise.
- A disposable database with synthetic data: 172,000 journals (384,000 lines, debits equal credits), 40,000 invoices, 32,000 payments, 50,000 job cards, 20,000 customers, 30,000 vehicles, 5,000 parts, 100,000 stock movements, 3 branches. Bulk-loaded with triggers off; the development database was not touched.
- Each endpoint: up to 30 sequential requests (fewer for slow ones). Load: a mixed read workload with 1 s think time for about 47 to 54 s per level.
- The measurement scripts were temporary and are not in the repository, so these runs cannot be repeated from it yet.

## API latency (ms, p50 / p95)

| Endpoint | Before | After | p95 target |
|---|---:|---:|---|
| Global search | 713 / 844 | 38 / 52 | met (200) |
| Sales targets | 1126 / 1333 | 119 / 150 | met (500) |
| Stock movement report | **HTTP 500** | 2275 / 2762 | works; **not met** |
| Alerts | 3848 / 4175 | 1217 / 1390 | **not met** (500) |
| Executive dashboard | 2752 / 3612 | 938 / 1103 | **not met** (500) |
| Low stock | 977 / 1178 | 372 / 507 | at the limit |
| Receivables aging | 1313 / 1513 | 722 / 838 | **not met** |
| Profit and loss | 1756 / 3062 | 1176 / 1382 | **not met** |
| Balance sheet | 372 / 508 | 274 / 391 | met |
| Sales report (unchanged) | 1234 / 1544 | 1222 / 1383 | **not met** |
| Trial balance (unchanged) | 463 / 574 | 448 / 558 | slightly over |
| General ledger (unchanged) | 538 / 699 | 546 / 638 | **not met** |
| Operations, customer reports (unchanged) | 366–384 / 489–521 | 370–384 / 502–534 | at the limit |
| me, company, unread count, journals, job card | 6–26 / 7–43 | 6–26 / 9–41 | met (200) |
| Jobs, customers, customer search (unchanged) | 52–74 / 69–127 | 55–73 / 77–130 | met |
| Vehicle search, parts list (unchanged) | 144–171 / 207–267 | 152–168 / 210–233 | **slightly over** (200) |

All 23 endpoints that answered before returned identical bodies afterwards (ignoring the `asOf` timestamp). The stock movement report had no "before" body; its figures are covered by the integration tests.

## Load

| Users | Before | After, same PostgreSQL container | After, PostgreSQL with 256 MB shared memory |
|---:|---|---|---|
| 10 | 5 errors of 238; p95 4257 ms | 0 of 350; p95 1837 ms | 0 of 351; p95 1699 ms |
| 50 | 74 errors of 534; p95 9229 ms | 39 of 776; p95 6351 ms | 0 of 651; p95 6996 ms |
| 100 | not completed | 20 of 837; p95 12091 ms | 4 of 811; p95 13063 ms |

No claim of support for 50 or 100 concurrent users: latency under load is far above target. At 100 users the remaining errors are "Unable to start a transaction" (database connections saturated). One request after the load run answered in 11 ms.

## Causes found and changes

| Cause | Change |
|---|---|
| Stock movement: four subqueries per part rescanned the opening and closing sets and hit the 5 s transaction limit | Totals per part computed once |
| Dashboard: five passes over the same ledger rows, and a disk sort for the journal count | One grouped pass; journals counted from `accounting.journal` |
| Aging: every invoice and bill loaded into the API, settled ones included | Only open documents leave the database |
| Sales target check ran the whole sales report | Monthly sales query only (same definition) |
| Low stock: one `OR` branch per reorder point, then quadratic lookups | Set filters and keyed lookups |
| Statements grouped every ledger line by account names | Summed per account id, then named |
| Search: no trigram indexes on customers, vehicles, job numbers | Migration `20261207090000_search_trigram_indexes`; job search split so each side uses its index |
| PostgreSQL ran out of shared memory under load (Docker default 64 MB) | `shm_size: 256mb` in both compose files |
| The dashboard page waited for the alerts | Alerts stream in separately (not timed in a browser) |

## Other measurements

- Web build before the change: 103 kB shared first-load JS; sign-in 165 kB; dashboard route 109 kB. Not re-recorded afterwards.
- API process memory during the final run: 672 MB at the end, 1130 MB peak. No "before" figure.
- **Not measured:** Lighthouse, LCP, INP, CLS, browser page-load times, mobile apps, write workflows under load (sales, stock changes, job creation), sign-in under load, memory leaks over time.

## Next, in order of expected value

1. Dashboard, statements, ledger and sales report still aggregate raw ledger lines on every request. Daily balance summaries would be the next step; they need a design decision because reports must reconcile and show freshness.
2. Alerts: serve the recorded alert events, or cache the live result briefly per scope.
3. Stock movement (1.5 MB) and receivables aging (1.5 MB) return unpaginated rows: paginate (contract change) or move to export, and compress responses.
4. Connection pool size and transaction wait limits under load.
5. Browser measurements (Lighthouse, Web Vitals), latency and error metrics in production, and a committed load-test script.
