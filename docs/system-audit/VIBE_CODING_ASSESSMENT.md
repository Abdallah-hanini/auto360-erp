# Vibe-coding assessment

This assessment separates two questions:
- **Who wrote it?** That is answered by the git history, not by how the code looks.
- **Does it show the engineering weaknesses typical of unreviewed, rapidly generated code?** That is answered by observable evidence.

## Evidence of AI authorship (process, not style)

- 108 of 122 commits carry `Co-Authored-By: Claude Opus 5.5` (80) or `Claude Sonnet 5.5` (28). The author field is "Claude" on 78 commits and "Developer" on 28.
- About 93,000 lines of code and 8,500 lines of Markdown in 14 days (2026-11-25 → 2026-12-08).
- 0 human reviews on the pull requests checked (#2, #3, #4, #10, #13, #14, #15, #16). PR #3 merged the minute it was opened; PR #15 after 48 minutes.

**Conclusion:** the system is AI-generated. The open question is whether it was engineered or merely generated. The answer is mixed: generated with strong automated guard rails, but without human review.

## The 18 indicators

| # | Indicator | Finding | Evidence | Severity |
|---|---|---|---|---|
| 1 | AI code without engineering review | **Present** | See above; AUD-002 | HIGH |
| 2 | Repeated code with small variations | **Present** | 60 inline copies of the branch check in 23 files; 10 private `can()`/`sees()` helpers with different parameter orders (AUD-011); ~5.4% of lines in repeated 8-line blocks (AUD-021) | MEDIUM |
| 3 | Excessive generic functions / abstractions | Not observed | Abstractions are thin (Prisma, Nest modules, one `Table` component); no layers without a purpose found | — |
| 4 | Hardcoded values and business rules | Mostly absent | Currency, tax, labour rates, wash hours and posting accounts are settings. `'QAR'` appears only as an OpenAPI example and a form default (`companies/new/page.tsx:64`). Business rules do live in PL/pgSQL as well as TypeScript (AUD-014) | LOW |
| 5 | Components with too many responsibilities | **Present** | `workshop/job.service.ts` 1,448 lines; `jobs/[jobId]/page.tsx` 720; `scripts/e2e-web.mjs` 3,195 (AUD-013) | MEDIUM |
| 6 | Inconsistent naming and standards | Partly | Formatting and naming are uniform (Prettier, ESLint clean). Authorisation helpers are inconsistent: `can`, `sees`, `mustBill`, `mustManageTax`, `mustManageCompany`, `canConfigure`, `transition`, `act` (AUD-003) | MEDIUM |
| 7 | Missing types, interfaces, validation | Not observed | Strict TypeScript; effectively 0 `any`; request bodies validated with zod (`ZodPipe`); OpenAPI-generated client types | — |
| 8 | Empty catches / swallowed exceptions | Rare | 1 empty catch (inline theme script, `lib/theme.ts:23`, intentional); 6 `.catch(() => null/undefined)`, each used to read an optional error body or a best-effort cleanup | LOW |
| 9 | Fake implementations / mock data in production paths | **Not in the ERP; present in the mobile apps** | ERP screens call real endpoints (browser tests drive them against a real database). The mobile apps show only a health check and a "not implemented yet" notice (AUD-006). Production also serves a demo with sample data (AUD-001), by the owner's choice | HIGH (mobile) |
| 10 | TODO / FIXME / placeholders / incomplete functionality | Partly | 0 TODO/FIXME. Incomplete features are stated openly instead: "refunds are not supported yet" (`billing.service.ts:600`), no purchase orders, supplier returns, opening balances or maker-checker (AUD-007) | HIGH |
| 11 | Unnecessary dependencies | Minor | A marketing film (1,920 lines) ships inside the ERP (AUD-025); Expo toolchain advisories for apps that do nothing yet (AUD-020) | LOW |
| 12 | Inconsistent architectural patterns | **Present** | Route guard declares read permission while services check write permission (99 of 135 write routes); two runtime modes (server / serverless) and two sign-in modes (Keycloak / built-in), each with its own code path | HIGH |
| 13 | Database queries / business logic in UI | Not observed | The web app talks only to the API (typed client plus 9 direct `fetch` calls for binary files). The only browser-side money maths is display totals (AUD-022) | LOW |
| 14 | Missing error and edge-case handling | Mostly handled | RFC 7807 problem responses; trigger messages mapped to 422; conflicts mapped to 409. Serialization failures are not retried (AUD-012) | MEDIUM |
| 15 | Excessive duplication | Moderate | See #2 | MEDIUM |
| 16 | Overcomplicated code for simple problems | Some | `TableCards` rewrites table roles in the DOM with a `MutationObserver` to show tables as cards on phones; the demo loader patches Prisma internals to simulate a clock (`scripts/demo-carwash.cjs`) | LOW |
| 17 | Comments that don't explain business logic | Mostly good | Comments explain why (e.g. "Repeated submission returns the payment it already recorded"). Documentation volume is excessive and partly stale (AUD-026) | LOW |
| 18 | Looks professional, does nothing | **Present in places** | Rate limiter that has no effect on the deployed runtime (AUD-004); placeholder mobile apps; route-level permissions that suggest read-only access on write routes | HIGH |

## Summary

| Aspect | Rating |
|---|---|
| Line-level code quality | Professional |
| Database integrity design | Professional, above average |
| Automated testing | Broad and meaningful (real database, real browser) |
| System design consistency | Weak: rules duplicated, security checks spread out, two of everything |
| Product completeness for an ERP | Prototype |
| Engineering process | Vibe-coded: generated fast, merged unreviewed, verified only by tests the same tool wrote |

The tests catch many errors, but they were written by the same AI that wrote the code. They prove the code does what the AI intended, not that the intention matches the business, the law or security best practice.

---

# Final audit verdict

**1. Is this system professionally engineered or primarily vibe-coded?**
Primarily AI-generated without human review, which is vibe-coding as a process. The output is unusually disciplined for that process, because strict linting, typing, database constraints and large test suites act as guard rails. The result is professional at the file level and inconsistent at the system level.

**2. What percentage of the codebase shows significant engineering weaknesses?**
Estimate: **about 15–20%**. This is a judgement, not a measurement. It counts:
- the oversized workshop service and pages;
- the 23 services with duplicated authorisation code;
- the duplicated UI pages;
- the placeholder mobile apps;
- the rate limiter.

The remaining ~80% (database, contracts, most services, tests) is sound.

**3. Is the architecture suitable for a commercial ERP?**
As a foundation, **yes**: modular monolith, PostgreSQL as the source of truth, typed contracts, branch scoping, audit log. As it stands, **no**: authorisation must be centralised, tenant isolation strengthened, reporting made to scale, and the two runtime and sign-in modes reduced to one each.

**4. Is the database design reliable?**
**Yes, it is the strongest part.** Integrity is enforced by the database itself:
- balanced journals;
- immutable postings and payments;
- no negative stock;
- tenant-consistent foreign keys.

The gaps are no row-level security, rules duplicated with the services, and no load-proven reporting.

**5. Is the system secure?**
**Not for real data in its current deployment.** The code fundamentals are good: MFA, hashed secrets, no SQL injection, safe uploads. But the live installation has a passwordless, writable public demo, ineffective rate limiting and an active setup token, and nobody has reviewed the security design. No penetration test was performed: **Not Verified**.

**6. Is it ready for production?**
**No.** Performance fails at 50–100 users, there's no monitoring, backups cover only a short window, key ERP workflows are missing, and the demo and production installations are the same.

**7. What are the five biggest risks?**
1. Real data entered into the installation that runs a writable public demo (AUD-001).
2. Unreviewed accounting and tax logic producing wrong books (AUD-002).
3. A missed write-permission check becoming privilege escalation (AUD-003).
4. Slowdowns and errors under ordinary peak load (AUD-005, AUD-012).
5. Data loss beyond Neon's short history, with no monitoring to notice failures (AUD-008, AUD-009).

**8. What must be fixed before production?**
Roadmap phase 1:
- separate the demo from production and turn off demo writes (AUD-001);
- create the owner account and delete the setup token (AUD-016);
- declare write permissions on routes and add the guard test (AUD-003);
- make rate limiting work on serverless (AUD-004);
- move to a paid Neon plan with backups and a tested restore (AUD-009);
- add error monitoring (AUD-008);
- load-test the deployed stack and fix the worst reports (AUD-005);
- build refunds and opening balances (AUD-007);
- have the accounting and tax rules reviewed by an accountant (AUD-002).

**9. Refactor the existing code or rebuild parts?**
**Refactor.** Nothing needs a full rewrite. Restructure these:
- authorisation, into one central policy layer;
- `JobService`, split by lifecycle stage;
- the browser test suite, split by module;
- the trigger versus service rule split (keep invariants in the database, workflows in code).

Build the mobile apps as new products, because there's nothing in them to refactor.

**10. Estimated effort to reach professional enterprise quality?**
Roughly **4–6 engineer-months** for phases 1–6, excluding the two mobile apps, which are about 2–3 engineer-months each for a first useful version. This is an estimate based on the findings, not on measured velocity, and it assumes one senior engineer reviewing everything the AI generates.
