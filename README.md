# Automotive ERP

Workshop, parts retail/wholesale, inventory, accounting, HR and CRM for automotive businesses, with three mandatory clients: a Next.js web ERP, a customer mobile app and a separate manager mobile app.

**Status:** Phase 0 is approved. Phase 1 is in progress: identity, organization and accounting are done in the API and the web ERP (staff sign-in through Keycloak), and the manager app comes next. See [STATUS.md](STATUS.md).

Read in this order: [CLAUDE.md](CLAUDE.md) (engineering charter) → [docs/BRD.md](docs/BRD.md) → [SRS](docs/SRS.md) → [ARCHITECTURE](docs/ARCHITECTURE.md) → [DATA](docs/DATA.md) → [ACCOUNTING](docs/ACCOUNTING.md) → [REPORTING](docs/REPORTING.md) → [MOBILE](docs/MOBILE.md) → [SECURITY_QA](docs/SECURITY_QA.md) → [ROADMAP](docs/ROADMAP.md).
Planning: [Phase 0 plan](docs/PHASE0_PLAN.md) · [Phase 1 plan](docs/PHASE1_PLAN.md) · [Phase 1 ERD](docs/ERD_PHASE1.md) · [Traceability matrix](docs/TRACEABILITY.md) · [Decisions and open questions](docs/DECISIONS.md) · [Original master specification](docs/spec/MASTER_SPECIFICATION.md).

## Layout

```
apps/
  api/              NestJS REST API (/api/v1, OpenAPI, RFC 9457 errors, Prisma)
  worker/           BullMQ background worker
  web-erp/          Next.js ERP web client (en/ar, RTL)
  customer-mobile/  Expo app for customers   (com.example.erp.customer — placeholder id)
  manager-mobile/   Expo app for managers    (com.example.erp.manager  — placeholder id)
packages/
  contracts/        openapi.json generated from the API + derived TypeScript types
  api-client/       typed client (openapi-fetch) used by all three clients
  validation/       Zod schemas (environment today; shared input rules later)
  localization/     en/ar catalogs, RTL direction, locale helpers
  design-tokens/    colors (WCAG-checked), spacing, type, touch targets
  web-ui/           React components for the web
  mobile-ui/        React Native components for both apps (UI only, no shared permissions)
  config/           shared ESLint / TypeScript / Jest presets
scripts/smoke.mjs   end-to-end smoke test (API + worker + web in Chromium)
docker-compose.yml  local PostgreSQL 16, cache Redis, queue Redis
```

## Prerequisites

Node 22 (`.nvmrc`), pnpm 10.28 (`corepack enable`), Docker with Compose. Target deployment is the shop's Windows PC (Docker Desktop + WSL 2); see [docs/DECISIONS.md](docs/DECISIONS.md) L-01 to L-06.

## Run locally

```bash
cd my_shope
pnpm install
cp .env.example .env && cp apps/api/.env.example apps/api/.env
cp apps/worker/.env.example apps/worker/.env && cp apps/web-erp/.env.example apps/web-erp/.env.local
pnpm db:up                      # PostgreSQL :5432, cache Redis :6379, queue Redis :6380
pnpm db:migrate                 # apply Prisma migrations
pnpm build
pnpm dev                        # api :4000, worker health :4100, web :3000, Expo dev servers
```

- API docs (non-production only): http://localhost:4000/api/docs
- Health: `GET /api/v1/health/live`, `GET /api/v1/health/ready` (503 with a per-dependency report if anything is down)
- Web: http://localhost:3000 (redirects to `/en` or `/ar` by `Accept-Language`)
- Mobile: `pnpm --filter @erp/customer-mobile dev` (or `manager-mobile`), then open in Expo Go / a simulator. On a physical device set `EXPO_PUBLIC_API_URL` to your machine's LAN address and add that origin to `API_CORS_ORIGINS`.

For local customer-app sign-in, run `pnpm auth:up`. This creates the development-only public Keycloak client `erp-customer-mobile` with PKCE; there are no bundled customer accounts. On launch, the app silently reuses an existing Keycloak SSO session for any provisioned user, then falls back to the sign-in screen if no session is available. API authorization and customer ownership checks still apply. Create test identities in the `erp` realm through Keycloak before signing in, for example with `docker compose exec keycloak bash /erp-scripts/bootstrap-admin.sh <username> <email> <first> <last> --no-otp` (the command prints a temporary password; create another username to test switching). The native app stores refresh credentials in SecureStore; the browser preview keeps tokens in memory only. Production customer registration/OTP remains unconfigured (D-09).

## Faster local run (one command)

```bash
pnpm start:local                # or double-click scripts/start-local.cmd on Windows
```

Starts the database, Redis and sign-in server, applies migrations, builds, runs the API, worker and web (http://localhost:3001) and opens the browser. Pages are built beforehand, so nothing compiles while you click. `--skip-build` reuses the last build; `--no-open` leaves the browser alone. It needs the setup below done once, and refuses a database that is not on this PC. Use `pnpm dev` while editing code.

## Demo mode

Passwordless, view-only sign-in for demonstrations, off by default: [docs/DEMO_MODE.md](docs/DEMO_MODE.md).

## Shop server (Windows PC)

Production runs on one Windows PC in the shop with Docker Desktop: HTTPS on the shop Wi-Fi, a local Keycloak for sign-in, and automatic backups. The owner's step-by-step guide is [docs/DEPLOY_WINDOWS.md](docs/DEPLOY_WINDOWS.md). Files are in `deploy/`. `pnpm deploy:verify --env-file <file>` checks a running server end to end.

For local development, `pnpm auth:up` starts Keycloak at http://localhost:8080 with the same `erp` realm. To sign in to the local web app:
1. Copy `apps/web-erp/.env.example` to `apps/web-erp/.env.local`.
2. Create a user: `docker compose exec keycloak bash /erp-scripts/bootstrap-admin.sh <user> <email> <first> <last>`.
3. Link it: `pnpm --filter @erp/api iam:bootstrap-admin --issuer http://localhost:8080/realms/erp --subject <USER_ID> ...`.

## Sign-in and first administrator

The API is an OIDC resource server: it verifies bearer tokens from the provider set by `OIDC_ISSUER`, `OIDC_AUDIENCE` and `OIDC_JWKS_URL` (see `apps/api/.env.example`). Without them, every endpoint except health returns 401. Production refuses to start without them.

Users are never created automatically. Provision the first platform administrator from their OIDC identity:

```bash
pnpm --filter @erp/api build
pnpm --filter @erp/api iam:bootstrap-admin --issuer https://id.example.com/realms/erp --subject <sub> --email ops@example.com --name "Ops"
```

That administrator then creates users (`POST /api/v1/users`) and companies (`POST /api/v1/companies`, naming the company's first admin). Company admins manage branches, roles, role assignments (company-wide or per branch), the chart of accounts, fiscal periods and journals. The full contract is in `packages/contracts/openapi.json`, and at `/api/docs` outside production.

## Quality gate

```bash
pnpm format:check && pnpm build && pnpm typecheck && pnpm lint && pnpm test
pnpm contracts:check                                   # OpenAPI + generated types are committed and current
createdb erp_shadow (or psql -c "CREATE DATABASE erp_shadow")
pnpm db:migrate && pnpm db:migrate:check               # migrations apply and match schema.prisma
pnpm --filter @erp/api test:integration                # real PostgreSQL + Redis
pnpm --filter @erp/worker test:integration             # real Redis
pnpm test:smoke                                        # boots built apps, checks health, renders en/ar in Chromium
pnpm auth:up && pnpm test:e2e-web                      # signs in through dev Keycloak and uses every web screen
```

Integration and smoke tests need the Docker services and fail (they never skip) when those are missing.
CI runs the same steps: `.github/workflows/ci.yml`.

## Changing the API contract

Edit DTOs/controllers in `apps/api`, then `pnpm contracts:generate` and commit `packages/contracts/openapi.json` and `src/generated.ts`. Clients only call the API through `@erp/api-client`.

## Synthetic sales demo

With the local PostgreSQL database running, seed clearly labelled synthetic customers, vehicles, parts,
stock, jobs, approved quotes and paid invoices:

```bash
pnpm --filter @erp/api demo:seed
```

The seed refuses production databases and uses the existing first company, branch and active user.

For demonstrating the reports, build a separate sample company with a year of history and readable
invented names (once per database, about 15 minutes; run `pnpm build` first and stop the app):

```bash
pnpm demo:showcase
```

It refuses production and non-local databases. Its figures, including the 5% demo tax, are illustrations.

## Adding a migration

`pnpm --filter @erp/api prisma:migrate:dev --name <change> --create-only`, review and hand-edit the SQL (constraints, indexes, locking), then apply. Never edit an applied migration.
