# Rollback

**App code (most cases).** Vercel → project → Deployments → pick the last good deployment →
*Instant Rollback* (or *Promote to Production*). Do it for `auto360-api` and/or `auto360-erp`.
Takes seconds; no data changes.

**Database migration.** Migrations only add tables/columns, so the previous app version keeps
working with the newer database; roll back the app as above. Do not delete migrated objects by
hand. If data itself must be restored: Neon → Branches → `production` → *Restore* to a time
before the problem (point-in-time). This **replaces current data** with the earlier state — ask
the owner first and note what was entered since.

**From the nightly backup** (when the change is older than Neon's history window). GitHub →
Actions → backup → pick the night → download the artifact. Then, on a computer with PostgreSQL 17
tools, into a **new empty** database (a new Neon branch or project, never over the live one):

```bash
gpg --decrypt erp-<date>.dump.gpg > erp.dump        # asks for BACKUP_PASSPHRASE
sha256sum -c erp-<date>.sha256                        # optional: the file is intact
pg_restore --no-owner --no-privileges --dbname="<new database URL>" erp.dump
```

Check the restored data, then point `DATABASE_URL`/`DIRECT_URL` at it and redeploy the API. Record
each restore drill (date, backup used, minutes taken) in STATUS.md.

**Secrets.** If a secret leaked, replace it in Vercel and redeploy: `CRON_SECRET`,
`WEB_SESSION_SECRET` (signs everyone out) are safe to rotate; the database password is rotated in
Neon (Roles → Reset password) and both `DATABASE_URL` and `DIRECT_URL` updated. Rotating
`AUTH_SECRET` signs everyone out and breaks enrolled authenticators — staff then need password
resets by an administrator.

**Back to the shop PC.** The Windows set-up (docs/DEPLOY_WINDOWS.md, Keycloak sign-in) is
unchanged and can be installed at any time; data would be moved with `pg_dump`/`pg_restore`.
