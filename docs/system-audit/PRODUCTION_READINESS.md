# Production readiness

**Score: 35 / 100. Verdict: not ready for real business data.**

| Area | State | Evidence |
|---|---|---|
| Environments | **Weak** | One live installation (Vercel `auto360-api` + `auto360-erp`, Neon `auto360-erp`) serves as both demo and "production" (AUD-001). Previews fail to start (AUD-027). No staging |
| Configuration | Good | Settings validated at start (`packages/validation/src/env.ts`); refuses example-text secrets; `/healthz` reports incomplete configuration |
| Docker | Good (alternative path) | `deploy/docker-compose.prod.yml` with Keycloak, Redis, Caddy, backups; built and verified in CI `deploy-verify` |
| CI/CD | Good | GitHub Actions: format, build, typecheck, lint, unit, contracts, migrations, integration, smoke, browser, Docker stack verify. Vercel deploys `main` automatically. 2 required checks before merge. No human review (AUD-002) |
| Database migrations | Good | SQL migrations applied by `scripts/migrate-deploy.sh` during the Vercel production build; no destructive changes so far. A failed migration stops the deploy, but there's no automatic rollback |
| Health checks | Good | `/api/v1/health/ready` (database), `/healthz` (web config) |
| Logging | Partial | Structured JSON logs; Vercel Hobby keeps them for 1 hour |
| Monitoring / alerting / error tracking | **Missing** | AUD-008 |
| Backups | **Weak** | Neon free plan, short point-in-time history; no automated off-site dump in the cloud; no restore drill recorded (AUD-009) |
| Rollback | Partial | `docs/ROLLBACK.md`: promote the previous Vercel deployment; database restore via Neon. Not rehearsed |
| Secrets | Partial | Vercel encrypted variables; setup token still active (AUD-016); production secrets also target previews |
| Hosting plan | **Not production grade** | Vercel Hobby (non-commercial use per Vercel terms, 1-hour logs, one build at a time) and Neon free tier |
| Performance | **Fails** | AUD-005 |
| Owner account | **Missing** | No platform administrator exists; only demo users |
| Business completeness | **Incomplete** | AUD-007; mobile apps placeholders (AUD-006) |
| Legal / tax decisions | **Open** | `docs/DECISIONS.md` lists open decisions (e.g. D-14 opening balances; tax set by an accountant) |

## Go-live checklist (minimum)
1. Separate demo and production installations; demo writes off in production.
2. Paid hosting suitable for commercial use (Vercel Pro or equivalent; Neon paid with 7–30 days of history).
3. Owner account created; setup token deleted.
4. Error monitoring and uptime alerts.
5. Automated daily off-site backup plus one documented restore drill.
6. Load test of the deployed stack meeting agreed targets.
7. Refunds and opening balances implemented; posting and tax rules signed off by an accountant.
8. Staging environment with its own database for pull-request previews.
