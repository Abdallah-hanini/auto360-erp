# AUTO360 — Automotive ERP

Workshop, parts and inventory, purchasing, accounting and reporting for automotive businesses, in English and Arabic (right-to-left). The full release has three clients: a Next.js web ERP, a customer mobile app and a separate manager mobile app.

## Status (December 2026)

| Area | State |
| --- | --- |
| Web ERP and API: workshop, appointments, quotes, invoices and payments, parts and stock, purchasing, accounting, reports, users and roles | Built and tested (browser and API integration tests in CI) |
| Customer mobile app | Early: sign-in and a home screen |
| Manager mobile app | Foundation screen only |
| Point of sale, online payments, HR and payroll, SMS/WhatsApp | Not built; some wait for owner decisions ([DECISIONS](docs/DECISIONS.md)) |
| Cloud production (Vercel + Neon) | **Not working yet:** the web app is deployed, the API and database are not set up. See [STATUS.md](STATUS.md) |

Details and history: [STATUS.md](STATUS.md).

Read in this order: [CLAUDE.md](CLAUDE.md) (engineering charter) → [docs/BRD.md](docs/BRD.md) → [SRS](docs/SRS.md) → [ARCHITECTURE](docs/ARCHITECTURE.md) → [DATA](docs/DATA.md) → [ACCOUNTING](docs/ACCOUNTING.md) → [REPORTING](docs/REPORTING.md) → [MOBILE](docs/MOBILE.md) → [SECURITY_QA](docs/SECURITY_QA.md) → [ROADMAP](docs/ROADMAP.md).
Planning: [Phase 0 plan](docs/PHASE0_PLAN.md) · [Phase 1 plan](docs/PHASE1_PLAN.md) · [Phase 1 ERD](docs/ERD_PHASE1.md) · [Traceability matrix](docs/TRACEABILITY.md) · [Decisions and open questions](docs/DECISIONS.md) · [Original master specification](docs/spec/MASTER_SPECIFICATION.md).

## The system

A modular monolith: one API holds the business rules, and every client calls it through a typed client generated from its OpenAPI contract (`/api/v1`, 156 paths, 192 operations). PostgreSQL is the only source of truth.

```mermaid
flowchart LR
  web["Web ERP<br/>Next.js, English and Arabic"] --> api["API<br/>NestJS, /api/v1"]
  cust["Customer app<br/>Expo (early)"] --> api
  mgr["Manager app<br/>Expo (foundation)"] --> api
  api --> db[("PostgreSQL<br/>authoritative")]
  api -. cache .-> cache[("Redis cache")]
  api -. jobs .-> queue[("Redis queue<br/>BullMQ")]
  queue --> api
  queue --> worker["Worker<br/>(heartbeat only today)"]
  api --- idp["Sign-in: built in,<br/>or Keycloak (OIDC)"]
```

The diagram shows the shop-server and local set-up, where exports are processed inside the API process. In the cloud set-up the API runs as a Vercel function without Redis queues: exports and follow-up work run inside the request, and a daily scheduled call checks alerts.

### Modules

| Area | What it covers |
| --- | --- |
| Customers and vehicles | Customer records and their vehicles |
| Workshop | Appointments, bays, job cards and job categories, labour time |
| Sales | Quotes and approvals, invoices, payments |
| Inventory | Parts and categories, stock, movements, transfers, special orders |
| Purchasing | Suppliers, purchase documents, supplier bills |
| Accounting | Chart of accounts, journals, fiscal periods, ledger, trial balance |
| Reports | Sales, profit and loss, balance sheet, cash flow, receivables, payables, tax, stock, operations, customers, targets; exports |
| Planning | Targets, reorder points and dashboard alerts |
| Administration | Companies, branches, users, roles and permissions, settings, audit log, notifications, search |

### How data is protected

- Company, branch, ownership and role checks run on the server; scope and totals sent by a client are not trusted.
- Money uses decimal arithmetic. Posted journals and stock movements are corrected by reversal, not edited.
- Stock and money changes are atomic, with database constraints, idempotency and concurrency control.
- Built-in sign-in stores passwords as salted scrypt hashes.

The full rules are in [CLAUDE.md](CLAUDE.md) and [SECURITY_QA](docs/SECURITY_QA.md).

## Technology

| Layer | Technology |
| --- | --- |
| Language and runtime | TypeScript 5.9, Node.js 22 |
| Monorepo | pnpm 10.28 workspaces, Turborepo 2 |
| API | NestJS 11 (Express), OpenAPI via Swagger, Zod 4 |
| Database | PostgreSQL 16, Prisma 6 with reviewed SQL migrations |
| Cache and jobs | Redis 7, BullMQ 5, ioredis |
| Web | Next.js 15, React 19, Tailwind CSS 4, Radix UI, Lucide icons, ECharts 6 |
| Mobile | Expo SDK 54, React Native 0.81, Expo Router, TanStack Query |
| Sign-in | Built-in accounts, or Keycloak 26 (OpenID Connect, `openid-client`, `jose`) |
| API contract | `openapi-typescript` and `openapi-fetch` |
| Files and logging | ExcelJS (spreadsheet exports), sharp (images), Pino (logs), Helmet (HTTP headers) |
| Hosting | Vercel and Neon (cloud), or Docker Compose with Caddy (shop server) |

## Tools

| Purpose | Tool |
| --- | --- |
| Unit and integration tests | Jest, Supertest, Testing Library for React Native |
| Browser tests and accessibility checks | Playwright, axe-core |
| Code quality | TypeScript type-check, ESLint 9, Prettier 3 |
| Continuous integration | GitHub Actions (`verify` and `deploy-verify`) |
| Local services | Docker Compose: PostgreSQL, two Redis instances, Keycloak |

| Command | What it does |
| --- | --- |
| `pnpm start:local` | Builds and runs the whole system on this PC |
| `pnpm dev` | Development mode with reload |
| `pnpm build`, `pnpm typecheck`, `pnpm lint`, `pnpm test` | Build and checks |
| `pnpm test:smoke`, `pnpm test:e2e-web` | Browser tests |
| `pnpm db:up`, `pnpm db:migrate`, `pnpm db:down` | Local database and Redis |
| `pnpm contracts:generate` | Regenerates the API contract and types |
| `pnpm demo:showcase` | Builds a sample company for demonstrations |
| `pnpm deploy:verify` | Checks a running shop server |

## Layout

```
apps/
  api/              NestJS REST API (/api/v1, OpenAPI, RFC 9457 errors, Prisma)
  worker/           BullMQ background worker (shop-server set-up; heartbeat only today)
  web-erp/          Next.js ERP web client (en/ar, RTL)
  customer-mobile/  Expo app for customers   (com.example.erp.customer — placeholder id)
  manager-mobile/   Expo app for managers    (com.example.erp.manager  — placeholder id)
packages/
  contracts/        openapi.json generated from the API + derived TypeScript types
  api-client/       typed client (openapi-fetch) used by all three clients
  validation/       shared Zod schemas: environment settings and input rules
  localization/     en/ar catalogs, RTL direction, locale helpers
  design-tokens/    colors (WCAG-checked), spacing, type, touch targets
  web-ui/           React components for the web
  mobile-ui/        React Native components for both apps (UI only, no shared permissions)
  config/           shared ESLint / TypeScript / Jest presets
deploy/             shop-server (Windows PC) production stack
marketing/          interactive product film and videos
scripts/            local start, smoke test, browser tests, sample company
docker-compose.yml  local PostgreSQL 16, cache Redis, queue Redis, Keycloak
```

## Prerequisites

Node 22 (`.nvmrc`), pnpm 10.28 (`corepack enable`), Docker with Compose.

## Run locally

```bash
git clone https://github.com/Abdallah-hanini/auto360-erp.git
cd auto360-erp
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

## Product film

An interactive introduction at `/en/experience` and `/ar/experience` (no sign-in; pictures of synthetic demo data only), plus 30-second vertical videos. See [marketing/interactive-video](marketing/interactive-video/README.md).

## Deployment

Two supported set-ups:

| | Cloud (chosen 2026-12-01) | Shop server |
| --- | --- | --- |
| Runs on | Vercel (web and API), Neon PostgreSQL | One Windows PC with Docker Desktop |
| Sign-in | Built into the app (`AUTH_MODE=builtin`) | Local Keycloak |
| Guide | [DEPLOYMENT](docs/DEPLOYMENT.md), [ROLLBACK](docs/ROLLBACK.md), [PRODUCTION_CHECKLIST](docs/PRODUCTION_CHECKLIST.md) | [DEPLOY_WINDOWS](docs/DEPLOY_WINDOWS.md), files in `deploy/` |

Every push to `main` builds both Vercel projects; the API's production build applies database migrations first. Secrets are entered in the hosting settings and never committed. `pnpm deploy:verify --env-file <file>` checks a running shop server end to end.

## Local sign-in (Keycloak)

For local development, `pnpm auth:up` starts Keycloak at http://localhost:8080 with the same `erp` realm. To sign in to the local web app:
1. Copy `apps/web-erp/.env.example` to `apps/web-erp/.env.local`.
2. Create a user: `docker compose exec keycloak bash /erp-scripts/bootstrap-admin.sh <user> <email> <first> <last>`.
3. Link it: `pnpm --filter @erp/api iam:bootstrap-admin --issuer http://localhost:8080/realms/erp --subject <USER_ID> ...`.

## Sign-in and first administrator

With `AUTH_MODE=builtin` the API signs staff in itself; the first owner is created once, as described in [DEPLOYMENT](docs/DEPLOYMENT.md). With `AUTH_MODE=oidc` (the default) the API is an OIDC resource server: it verifies bearer tokens from the provider set by `OIDC_ISSUER`, `OIDC_AUDIENCE` and `OIDC_JWKS_URL` (see `apps/api/.env.example`). Without them, every endpoint except health returns 401. Production refuses to start without them.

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
CI runs the same steps (`.github/workflows/ci.yml`), plus a check of the shop-server stack. Changes reach `main` through pull requests that must pass both CI jobs (`verify` and `deploy-verify`).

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
