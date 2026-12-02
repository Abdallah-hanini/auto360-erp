# Database set-up (Neon)

- Project `auto360-erp`, branch `production`, database `erp`, role `erp_owner`, region AWS eu-central-1 (Frankfurt), PostgreSQL 16.
- Extensions used: `pgcrypto`, `btree_gist`, `pg_trgm` (created by the first migration; all available on Neon).
- Two connection strings: **pooled** (`-pooler` in the host) for the running app (`DATABASE_URL`, with `pgbouncer=true&connection_limit=1`), **direct** for migrations (`DIRECT_URL`). See DEPLOYMENT.md.
- Migrations: hand-reviewed SQL in `apps/api/prisma/migrations`, applied by `prisma migrate deploy` during the API build on Vercel. They only add; nothing is dropped. Never run `migrate reset` or `migrate dev` against Neon.
- Backups: Neon keeps a short history for point-in-time restore (the free plan keeps only a short window; see Neon → Settings). For a longer safety net take a manual copy before risky changes: Neon → Branches → *Create branch* from `production` (a branch is a full copy) — or `pg_dump "$DIRECT_URL" -Fc -f erp-YYYYMMDD.dump` from a PC with PostgreSQL tools.
- Only synthetic data is used in development; production starts empty (no data moved from the shop PC, which was never installed).
