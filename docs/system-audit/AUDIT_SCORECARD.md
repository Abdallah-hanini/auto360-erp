# Audit scorecard

Commit `7746133`, audited 2026-12-10. Scores are the auditor's judgement against the evidence in `FINDINGS_REGISTER.md`. They are not measurements. Where evidence was missing, the score was lowered rather than assumed.

| Area | Score | Weight | Weighted | Main reasons |
|---|---:|---:|---:|---|
| Architecture | 68 | 15% | 10.20 | Clean modular NestJS + Next.js monorepo with typed OpenAPI contracts (+). Authorisation spread across services behind read-level route guards (AUD-003), duplicated rules in triggers and services (AUD-014), two runtime modes, very large services (AUD-013) (−). |
| Code Quality | 70 | 15% | 10.50 | Strict types, lint clean, no TODOs, no `any` (+). 60 copies of the branch check, 10 helper variants, files up to 1,448 lines, ~5% repeated UI blocks (−). |
| Frontend | 60 | 10% | 6.00 | Server components, typed client, i18n/RTL, accessibility scans, phone layout (+). Both mandatory mobile apps are placeholders (AUD-006), open hydration error (AUD-017), 720-line pages, no loading boundaries (−). |
| Backend | 70 | 10% | 7.00 | Consistent problem+json errors, validation with zod, transactions, idempotency, optimistic locks, audit trail (+). Authorisation pattern (AUD-003), no retry on conflicts (AUD-012), incomplete workflows (AUD-007) (−). |
| Database | 82 | 10% | 8.20 | Strongest area: constraints, immutability triggers, balanced-journal checks, tenant-safe foreign keys, Decimal money, safe migrations (AUD-028) (+). No row-level security (AUD-015), logic duplicated in PL/pgSQL (AUD-014) (−). |
| Security | 62 | 15% | 9.30 | Solid sign-in, MFA, no SQL injection, safe uploads (+). Public writable demo on the production installation (AUD-001), rate limiting ineffective on serverless (AUD-004), setup token still active (AUD-016), write checks hidden in services (AUD-003) (−). |
| Performance | 40 | 10% | 4.00 | The project's own load test fails targets at 50 and 100 users (AUD-005); nothing measured on the deployed stack; 500 and 1,000 users never tested. |
| Testing | 72 | 10% | 7.20 | 382 unit, 366 integration (real PostgreSQL), 70 browser tests, migration-drift and contract-drift checks in CI (+). No coverage measurement (AUD-018), CI does not test the production configuration (AUD-010), no load test in CI, trivial mobile tests (−). |
| Maintainability | 58 | 3% | 1.74 | AI-authored with no human review (AUD-002), oversized files, stale status documents (AUD-026). |
| Production Readiness | 35 | 2% | 0.70 | Free-tier hosting, no monitoring (AUD-008), short backup window (AUD-009), no owner account, demo writable in production, fails load targets. |
| **Overall (weighted)** | | | **64.8 / 100** | |

**Classification: 50–69, "Significant engineering weaknesses".**

The overall score is held down mainly by performance, production readiness and process. Code-level craftsmanship and the database design are clearly better than the overall number suggests (70 and 82).

This classification is an audit guideline, not proof that the system is safe in production.
