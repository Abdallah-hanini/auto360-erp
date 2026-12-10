# Demo mode (Quick Demo Access)

For product demonstrations: the sign-in page offers chosen, existing users and signs one in without a username or password. **Off by default in every environment.**

> Anyone who can open the sign-in page can see everything the listed accounts can see. Turn it on only for data that may be shown, and prefer a separate demonstration installation over the shop's live one.

## Environment variables

| Variable | Where | Default | Meaning |
|---|---|---|---|
| `ENABLE_DEMO_MODE` | API **and** web | `false` | `true` turns demo mode on. Other values than `true`/`false` stop the server at start. |
| `DEMO_ALLOW_CHANGES` | API | `false` | `true` lets demo sessions add and change data within their roles. See below. For a demonstration installation only. |
| `DEMO_COMPANY_CODES` | API | empty | With `DEMO_ALLOW_CHANGES`: codes of the sample companies demo sessions may change. Any other company stays read-only to them; empty means no changes at all. |
| `DEMO_USER_EMAILS` | API | empty | Comma-separated e-mail addresses of existing users who may be entered. Empty: nobody. If several users share a listed address, all of them are offered. |
| `DEMO_AUTH_SECRET` | API | none | At least 32 random characters; signs demo sessions only. Required when demo mode is on. Changing it ends all demo sessions. |
| `DEMO_SESSION_MINUTES` | API | `60` | Length of a demo session (5–240). Not renewed. |
| `DEMO_LOGIN_PER_MINUTE` | API | `20` | Demo sign-ins per minute per calling address. The web server is one address, so this is the total for all visitors. |

Local development: add `ENABLE_DEMO_MODE`, `DEMO_USER_EMAILS` and `DEMO_AUTH_SECRET` to `apps/api/.env`, add `ENABLE_DEMO_MODE=true` to `apps/web-erp/.env.local`, and restart. Generate a secret with `node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"`.

Demo mode creates no users. To show a role, create the person on the **Users** page, give them the role, and list their e-mail.

## Sign-in flow

1. With demo mode on, `/session/login` opens `/<locale>/sign-in`. It shows the ordinary sign-in (built-in form, or a button on to Keycloak) beside **Quick Demo Access**.
2. The web server asks the API for the listed accounts.
3. **Login as this user**, under a selected card or under the **Switch user** dropdown in the sign-in box, runs a server action, which posts the user id to the API.
4. The API checks that demo mode is on and that the user is listed and active (a disabled built-in account is also refused), writes the audit event `iam.demo.sign-in` and returns a short-lived token.
5. The web server stores it in the usual encrypted, HTTP-only session cookie. The browser never sees the token.
6. The person lands on their company's dashboard (or the company list when they belong to several).
7. **Exit demo**, **Sign out** and **Switch user** clear the cookie and return to the sign-in page.

The token goes through the same global guard and permission checks as any other: roles and permissions come from the database on every request. On each request the user must still be active and listed.

## Limits of a demo session

- **View only by default.** The API refuses every request other than `GET`, `HEAD` and `OPTIONS` with 403, whatever the role allows. That covers postings, payments, stock, users, settings, deletions and also new exports and marking notifications read.
- **With `DEMO_ALLOW_CHANGES=true`** (owner's decision, 2026-12-07, for the demonstration installation): a demo session may add and change data that its role allows (orders, invoices, payments, stock, customers…). The permission checks still apply. Never open to it: users, roles, role assignments, ready-made roles, passwords and companies (403 "Demo sessions cannot change users, roles, passwords or companies"), and nothing at all for a platform administrator's account. Anyone who opens the sign-in page can then change the sample data, and posted entries are permanent: use it only on an installation that holds sample data. The header strip says "Sample data: you can add and change it". Changes reach only the companies listed in `DEMO_COMPANY_CODES` (403 "Demo sessions can change only the sample company" elsewhere), so real data in the same database would stay out of reach (audit AUD-001, 2026-12-10).
- It cannot be renewed. Signing out clears the cookie; a copy of the token would stay valid until it expires. Removing the user from the list, deactivating them or turning demo mode off ends it at once.
- A header strip shows **Demo mode**, the person's name and role, and **Exit demo**.

## API

Both answer 404 when demo mode is off. Neither needs a token.

### `GET /api/v1/auth/demo/users`

```json
{ "users": [ { "id": "uuid", "displayName": "…", "isPlatformAdmin": false,
  "roles": [ { "name": "…", "nameAr": null, "companyName": "…", "companyNameAr": null, "branchName": null, "branchNameAr": null } ],
  "areas": ["accounting", "reporting"] } ] }
```

No e-mail addresses, sign-in identifiers or credential data. There is no department or role-description field in the database: the card shows branch, company and the permission areas.

### `POST /api/v1/auth/demo/login`

Body `{ "userId": "uuid" }`. 200: `{ "accessToken", "expiresIn", "subject", "companyIds": [], "locale" }`. 400: malformed. 403: not listed, inactive or unknown (one answer for all). 429: too many attempts.

### Changes to existing responses

`GET /api/v1/me` adds `demo` and `demoChanges` (booleans), and each assignment adds `roleName` and `roleNameAr`.

## Database

No migration, no new tables or columns, no users or credentials created or changed. The only write is the audit event.

## Sample data for a demonstration installation

`scripts/demo-showcase.cjs` (a year of workshop, stock and accounting) and `scripts/demo-carwash.cjs` (car wash: services and prices, stations, one person per ready-made role, 45 days of washes, today's board, bookings) go through the real API. They refuse any database but a local one unless `DEMO_REMOTE_TARGET=GAC-DEMO` is set (car wash script), and then also refuse a database that holds any other company. The car wash script prints the `DEMO_USER_EMAILS` line to use.

## Tests

- `apps/api/test/demo.int.test.ts`: off by default; listing and refusals; seven roles (allowed and refused reads, other company, refused changes); deactivation; forged tokens; ordinary sign-in; rate limit.
- Roles in tests are synthetic fixtures. The product shows whatever the database holds.
