# Cloud migration: Vercel + Neon (owner decision 2026-12-01)

The owner chose to move AUTO360 from the shop PC to the cloud: **Vercel only** for the web app and the API, **Neon PostgreSQL** for the data, **sign-in built into the app**, and the **Vercel free (Hobby) plan**.

## Recorded risks the owner accepted

- **Vercel Hobby is for personal, non-commercial use** (Vercel Terms of Service). Running a business system on it can lead to the project being suspended. Moving to Vercel Pro (about $20 per month) needs no code change.
- **Hobby scheduled jobs run once a day**, so nothing may depend on frequent background jobs (see Phase 2).
- **Neon free plan: 1 GB per branch.** Check-in photos are stored in the database and will use most of it; photo storage will need a plan before it fills up.
- Business data leaves the shop and the system is reachable from the internet (sign-in with password and authenticator code required).

## What exists

| Part | Today | On Vercel |
|---|---|---|
| Web (Next.js 15, Node 22) | container | Vercel project (native) |
| API (NestJS 11) | long-running server with 3 timers | one Vercel function; timers replaced (Phase 2) |
| Export worker (BullMQ) + Redis | container + 2 Redis | removed: exports generated in the request |
| Notifications (outbox, every 2 s) | timer | delivered right after the change that causes them |
| Alerts (every 15 min) | timer | checked when the dashboard or Alerts page opens (if older than 15 min) + daily Vercel cron |
| Keycloak (sign-in, TOTP) | container | replaced by sign-in in the app (Phase 3) |
| PostgreSQL 16 | container | **Neon project `auto360-erp`**, Frankfurt, PostgreSQL 16 |
| Backups | every 6 h to a folder | Neon point-in-time restore (6 h history on free plan) + optional daily export |

## Phases

| Phase | Work | State |
|---|---|---|
| 1 | Neon project `auto360-erp` (branch `production`, database `erp`), connectivity and extensions checked (btree_gist, pg_trgm, pgcrypto) | ✅ 2026-12-01 |
| 2 | API as a Vercel function; inline notifications and exports; alerts on demand + daily cron; no Redis | ✅ 2026-12-01: serverless.int 5/5; full browser suite 55/55 with API_RUNTIME=serverless, no Redis, no timers |
| 3 | Built-in sign-in (AUTH_MODE=builtin): hashed passwords, authenticator codes, lock-out, rotating sessions, staff onboarding, one-time first-owner setup; English/Arabic sign-in pages | ✅ 2026-12-01: sign-in.int 6/6 (288/288 overall); browser suite 55/55 built-in and 55/55 Keycloak |
| 4 | Vercel projects `auto360-api` / `auto360-erp` from GitHub (Frankfurt, Node 22), non-secret settings, docs (DEPLOYMENT, DATABASE_SETUP, ROLLBACK, PRODUCTION_CHECKLIST, .env.example) | ◐ waiting for the owner to enter the secret settings (they cannot pass through this session), then redeploy, first owner, smoke test |

No production data exists yet (the shop PC installation was never completed), so nothing has to be moved.
