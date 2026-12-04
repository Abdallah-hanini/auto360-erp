# Cloud deployment (Vercel + Neon)

Owner decision 2026-12-01 (DECISIONS D-01, D-03): the ERP runs on Vercel (free Hobby plan) with
the database on Neon (free plan). The shop-PC set-up (docs/DEPLOY_WINDOWS.md) stays available.

| Part | Where | Address |
|---|---|---|
| Web app (staff) | Vercel project `auto360-erp`, folder `apps/web-erp` | https://auto360-erp.vercel.app |
| API | Vercel project `auto360-api`, folder `apps/api` | https://auto360-api.vercel.app |
| Database | Neon project `auto360-erp`, branch `production`, database `erp` (Frankfurt) | — |

Both Vercel projects run in Frankfurt (`fra1`), next to the database, on Node 22.
Every push to `main` on GitHub deploys both. The API build runs `prisma migrate deploy` against
the database first; a failed migration stops the deployment and the previous one stays live.
Only production builds migrate (`VERCEL_ENV=production`); preview builds skip the step. A preview
that is given the production database can still read and write its data, and one that needs a new
migration will not work against it, so give *Preview* its own database (a separate Neon branch,
migrated by hand).

## Settings

Already set (not secret): API `AUTH_MODE=builtin`, `API_RUNTIME=serverless`,
`API_CORS_ORIGINS=https://auto360-erp.vercel.app`, `LOG_LEVEL=info`; web `AUTH_MODE=builtin`,
`WEB_PUBLIC_URL=https://auto360-erp.vercel.app`, `API_INTERNAL_URL=https://auto360-api.vercel.app`.

**Secret values — the owner enters these** (Vercel → project → Settings → Environment Variables,
environment *Production*, tick *Sensitive*). They are never written to the repository or chat.

| Project | Name | Value |
|---|---|---|
| auto360-api | `DATABASE_URL` | Neon → Connect → *Pooled connection* string, with `&channel_binding=require` removed and `&pgbouncer=true&connection_limit=1` added at the end |
| auto360-api | `DIRECT_URL` (optional) | Neon → Connect → *Connection pooling* off → that string, with `&channel_binding=require` removed. If unset (or not a `postgresql://` URL) the build derives it from `DATABASE_URL` (`scripts/migrate-deploy.sh`) |
| auto360-api | `AUTH_SECRET` | a new random value (below) |
| auto360-api | `AUTH_SETUP_TOKEN` | a new random value (below); removed again after the first owner is created |
| auto360-api | `CRON_SECRET` (optional) | a new random value (below); without it the daily alert check does not run (alerts are still checked whenever someone opens the dashboard) |
| auto360-erp | `WEB_SESSION_SECRET` | a new random value (below) |

A random value in PowerShell (run once per secret; 64 characters):

```powershell
$b = New-Object byte[] 32; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b); ([BitConverter]::ToString($b) -replace '-').ToLower()
```

Secrets must be random text without spaces or `< >`; the server refuses example text. Changing `AUTH_SECRET` later signs everyone out and makes enrolled authenticator apps unusable
(everyone would have to be reset), so keep it safe. `WEB_SESSION_SECRET` may be changed at any
time (everyone signs in again).

After saving the secrets: Vercel → `auto360-api` → Deployments → latest → *Redeploy*; when it is
ready, the same for `auto360-erp`.

## First owner (once)

```powershell
$body = @{ token = '<AUTH_SETUP_TOKEN value>'; username = 'owner'; email = '<your e-mail>'; firstName = '<first name>'; lastName = '<last name>' } | ConvertTo-Json
Invoke-RestMethod -Method Post -Uri https://auto360-api.vercel.app/api/v1/auth/setup -ContentType 'application/json' -Body $body
```

The answer shows a temporary password once. Open https://auto360-erp.vercel.app, sign in, choose
your own password and set up the authenticator app. Then **delete `AUTH_SETUP_TOKEN`** in Vercel
(the endpoint also refuses once an owner exists). Create the company from the home page and add
staff from *Users*.

## Checks after each deployment

- https://auto360-api.vercel.app/api/v1/health/ready → `"status":"ok"` with database `up`.
- https://auto360-erp.vercel.app → sign-in page; signing in reaches the company list.
- Vercel → `auto360-api` → Settings → Cron Jobs: `/api/v1/cron/daily` listed (01:30 UTC).

## Known limits of the free plans

- Vercel Hobby is for non-commercial use; the shop may need Pro (about USD 20/month) — owner accepted the risk.
- Cron runs once a day (alerts are also checked whenever someone opens the dashboard or alerts page).
- Requests are limited to 4.5 MB: check-in photos larger than that in one upload fail; upload fewer photos at a time.
- Neon free plan has a small storage limit per branch; photos are stored in the database, so watch the size (Neon → Usage).
- A function stops after 60 s: very large exports should be narrowed by date.
