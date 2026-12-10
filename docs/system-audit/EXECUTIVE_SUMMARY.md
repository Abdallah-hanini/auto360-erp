# Executive summary — AUTO360 ERP engineering audit

**Scope:** whole repository `Abdallah-hanini/auto360-erp` at commit `7746133` (main, 2026-12-08), plus the live configuration on Vercel and Neon (read-only). Audited 2026-12-10. No code, configuration or data was changed.

**Overall score: 64.8 / 100 — "Significant engineering weaknesses"** (see `AUDIT_SCORECARD.md`).

## The short answer

This is not sloppy code. At the level of individual files it is **disciplined, typed and heavily tested**, and the database is designed by someone who understands accounting integrity. It is also **almost entirely AI-generated, built in 14 days, and never reviewed by a person**. Its weaknesses are the ones that kind of process produces:
- the same rule repeated in many places;
- security checks spread out rather than designed centrally;
- features that look complete but stop short of real business needs;
- an operating setup (free tier, no monitoring, writable public demo) that is not production grade.

It is a strong prototype and a reasonable foundation. It is **not ready to run a real business's books** today.

## Facts behind the verdict

| | |
|---|---|
| Size | ~93,000 lines of code (API 31k, web 33k, tests 12k, migrations 6.5k) + 8,500 lines of documents |
| Built | 2026-11-25 → 2026-12-08 (14 days), 122 commits |
| Authorship | 108 of 122 commits co-authored by Claude models; 0 human reviews on the 8 pull requests checked; PRs of 3,000–35,000 lines merged in minutes to hours |
| Automated checks (run 2026-12-10) | lint ✓, typecheck ✓, format ✓, 382 unit tests ✓ |
| Integration / browser tests | 366/366 and 70/70 on identical code, 2026-12-08 |
| Code smells | 0 TODO/FIXME, ~0 `any`, 0 `@ts-ignore`, 0 `console.log`, 1 intentional empty catch |
| Database | 221 CHECK constraints, 67 triggers, immutable journals, stock movements and payments, balanced-journal check, Decimal money |
| Load | Own test: p95 7 s at 50 users, 13 s with errors at 100 users |

## Major risks

1. **A public, passwordless demo with write access runs on the same installation called "production"** (AUD-001). Today it only holds sample data; if real data goes in, anyone can change it.
2. **No human has reviewed the code or the accounting and tax rules** (AUD-002).
3. **Write permissions are checked deep in services behind read-level route guards**, using about seven different helper styles (AUD-003). Correct where sampled, but one omission becomes a privilege-escalation bug.
4. **Performance fails at 50–100 concurrent users**, and nothing has been measured on the live stack (AUD-005).
5. **Not operable in production:** rate limiting doesn't work on serverless (AUD-004), no error monitoring (AUD-008), a 6-hour backup window (AUD-009), no owner account, and the setup token is still active (AUD-016).

Functional gaps for a commercial ERP:
- no refunds;
- no opening balances;
- no purchase orders or supplier returns;
- no maker-checker approval;
- no point of sale, HR or expenses;
- both mobile apps are placeholders (AUD-006, AUD-007).

## Verdict

- **Refactor, don't rebuild.** The data model, the integrity rules and the test suite are worth keeping.
- **Before real data:** fix the items in `RECOMMENDED_REFACTORING_ROADMAP.md`, phase 1, about 2–3 engineer-weeks.
- **To reach professional enterprise quality:** roughly 4–6 engineer-months, excluding the two mobile apps. This is an estimate, not a measurement.

Detailed answers to the ten verdict questions are in `VIBE_CODING_ASSESSMENT.md` → "Final audit verdict".
