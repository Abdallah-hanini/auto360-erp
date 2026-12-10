# Testing and quality audit

**Score: 72 / 100. Maturity: "defined and automated", not yet "measured".**

## Inventory

| Level | Count | Runs | Result |
|---|---:|---|---|
| Unit (Jest), all packages | 382 tests, 67 suites | CI + local | **Pass** (run 2026-12-10) |
| API integration (real PostgreSQL + Redis) | 366 tests, 32 suites, 12,050 lines | CI | Pass on identical code 2026-12-08; **not re-run in this audit** (database container not running) |
| Worker integration | present | CI | Not re-run |
| Browser end-to-end (Playwright) | 70 checks in one 3,195-line script | CI (Keycloak mode); manual (built-in mode) | 70/70 on 2026-12-08 |
| Accessibility | axe WCAG 2.2 A/AA scan inside the browser suite | CI | Pass |
| Contract drift | `contracts:check` | CI | Pass |
| Migration drift | migrations vs `schema.prisma` | CI | Pass |
| Production stack check | `deploy/scripts/verify-deployment.mjs` on the Docker stack | CI `deploy-verify` | Pass |
| Mobile | 10 tests (render and auth) | CI | Pass; trivial |
| Load / performance | manual, once (`docs/PERFORMANCE.md`) | not in CI | Failed targets |
| Security | negative access tests in integration (demo, access, sign-in); no scanner or pen test | — | — |
| Coverage | **not measured** | — | **Not Verified** (AUD-018) |

## Quality of the tests
- **Meaningful assertions.** Integration tests hit a real database and check business outcomes: balanced journals, ledger reconciliation of reports, stock never negative, refusal codes, audit rows, idempotency, concurrent bookings ("never puts two cars on one station, however many ask at once"). Mocks are rare and limited to the identity provider and mobile config.
- **Negative scenarios.** Present for permissions, branch scope, other company (404), self-approval, closed periods, stale versions, unbalanced journals.
- **Financial and inventory edge cases.** Covered: discounts with approval, credit notes, partial payments, weighted-average cost, counted adjustments, transfers. Not covered, because they don't exist: refunds, multi-currency, opening balances, period reopen.

## Gaps
1. **Same author for code and tests** (AUD-002). The tests check the AI's understanding of the rules. No independent acceptance tests from someone who knows the business.
2. **CI doesn't test the production configuration** (AUD-010).
3. **Flakiness.** Hydration error #418 failed CI once (AUD-017).
4. **No coverage numbers** (AUD-018).
5. **No load or performance test in CI** (AUD-005).
6. **No direct tests of PL/pgSQL triggers.** They are only exercised through the API.
7. **Maintainability.** The 3,195-line browser script runs as one sequence, so a failure early on cascades into later checks (seen during this project).

## Recommendations
- Coverage with floors per critical module (S).
- CI job for built-in sign-in and the serverless runtime (S).
- Split the browser suite per module with independent fixtures (M).
- Scheduled load test against a staging stack (M).
- Business acceptance tests written with an accountant for posting and tax (M).
