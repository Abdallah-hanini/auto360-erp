# Production checklist (cloud)

Before the first real use:

- [x] Neon project, database and extensions (phase 1)
- [x] API runs serverless without Redis; daily cron; inline exports and notifications (phase 2, browser suite 55/55)
- [x] Built-in sign-in with authenticator codes, lock-out and rotating sessions (phase 3, 55/55)
- [x] Vercel projects `auto360-api` and `auto360-erp` linked to GitHub, Frankfurt, Node 22, non-secret settings
- [ ] Owner: secret settings entered in Vercel (DEPLOYMENT.md → Settings)
- [ ] Owner: redeploy both projects; API build applied the migrations
- [ ] Health check `…/api/v1/health/ready` answers ok
- [ ] Owner: first owner account created; `AUTH_SETUP_TOKEN` deleted
- [ ] Owner signed in with own password and authenticator; company created
- [ ] Smoke test: one customer, vehicle, job card, invoice and payment with synthetic data, then cancelled/reversed
- [ ] Tax set-up entered by the accountant (D-05) before real invoices
- [ ] Decide on Vercel Pro (commercial use) — owner
- [ ] Neon usage checked after the first week (storage, compute hours)
