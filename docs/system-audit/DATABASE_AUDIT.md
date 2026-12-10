# Database audit

**Score: 82 / 100**, the strongest area of the system.

## Inventory
- PostgreSQL 16 (Neon in production). Prisma schema with 76 models in 10 schemas: accounting 12, carwash 17, crm 2, iam 5, inventory 7, org 3, platform 6, purchasing 4, reporting 4, workshop 21.
- 41 migrations, written as SQL and applied with `prisma migrate deploy`. CI checks that migrations apply and match `schema.prisma`.

| Object | Count |
|---|---:|
| Tables | 76 |
| Foreign keys | 134 (86 composite with `company_id`) |
| CHECK constraints | 221 |
| UNIQUE constraints / indexes | 104 |
| Indexes | 197 |
| Triggers | 67 (8 deferrable constraint triggers) |
| PL/pgSQL functions | 59 |
| EXCLUDE constraints | 2 |
| Views | 3 |
| Row-level security policies | 0 |
| Table or column drops in migrations | 0 |
| `Float` columns | 0 (69 `Decimal`) |

## ERP-specific integrity

| Requirement | Status | Evidence |
|---|---|---|
| Balanced journals | **Enforced in database** | `journal_balanced`, `journal_line_balanced` deferrable constraint triggers |
| Posted entries immutable | **Enforced** | `journal_immutable`, `journal_line_immutable`, `*_no_truncate`; correction only by reversal |
| Closed periods | **Enforced** | `journal_period_check`, `fiscal_period_guard`; reopening blocked (T-18) |
| Stock movement traceability | **Enforced** | `stock_movement_immutable`; every receipt, issue, transfer and adjustment is a movement |
| No negative stock | **Enforced** | `stock_guard`, CHECK on stock quantities; integration test |
| Payments immutable; no handover while owed | **Enforced** | `payment_immutable`, `payment_guard`, `job_card_delivery_paid`, `wash_order_collect` |
| Supplier bill lines add up | **Enforced** | `supplier_bill_lines_add_up` |
| Multi-branch isolation | **Partly in database** | Composite foreign keys stop cross-company references; branch scope is enforced in the API only |
| Multi-company isolation | **Application only** | No row-level security (AUD-015) |
| Audit log | **Enforced** | `audit_event_immutable`, `audit_event_no_truncate` |
| Concurrency | **Good** | Version columns, `FOR UPDATE`, advisory locks; EXCLUDE stops double-booked stations and bays |
| Soft delete | Not used | Status columns (`active`/`inactive`) and immutability instead, which suits accounting data |
| Audit fields | Present | `created_at` and `updated_at` on business tables, `version` on editable records, `created_by` on 15 tables; every change also writes `platform.audit_event` |

## Weaknesses
1. **No row-level security** (AUD-015).
2. **Business workflows duplicated in triggers** (AUD-014). `job_part_reservation` is defined in two migrations; status machines live in both PL/pgSQL and TypeScript.
3. **Some child foreign keys use only `id`** (e.g. invoice line → invoice, bill line → bill). The child also carries `company_id`, so a mismatch is theoretically possible. Low risk, because inserts go through services and triggers.
4. **Reporting aggregates raw ledger lines on every request.** There are no maintained balance tables, so performance degrades as history grows (AUD-005).
5. **N+1 queries:** none found in the services read. Grants are re-read per action (see backend audit). Full N+1 analysis is **Not Verified** (no query logging under load).
6. **Indexes:** a foreign-key index migration was added on 2026-12-07 (`20261218090000_foreign_key_indexes`). Index use under production data volumes is **Not Verified**.
7. **Backups:** Neon free plan, short history (AUD-009).

## Data-corruption scenarios considered
- Unbalanced journal: blocked by a deferrable trigger at commit.
- Editing a posted invoice, payment or movement: blocked by immutability triggers.
- Negative stock under concurrent issue: row lock plus guard trigger.
- Cross-company reference: blocked by composite foreign keys.
- Query that forgets `company_id`: **not blocked by the database** (AUD-015).
- Wrong posting account configuration: allowed, which is a business-configuration risk. Posting settings have no accountant sign-off (AUD-002).

## Recommendations
- Row-level security on `company_id` (M–L).
- Keep invariants in triggers; move workflow state machines to services; add SQL-level tests for triggers (M).
- Maintained balance tables for the ledger and stock valuation (M).
- Paid Neon plan with longer history; scheduled `pg_dump`; restore drill (S).
