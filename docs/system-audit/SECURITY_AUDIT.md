# Security audit

**Score: 62 / 100**

Method: code and configuration review against the OWASP Top 10, `pnpm audit`, and the live Vercel and Neon configuration (read-only). **No penetration test or active attack was performed.** Exploitability in production is therefore **Not Verified** unless stated.

| OWASP area | Status | Evidence / finding |
|---|---|---|
| A01 Broken access control / IDOR | **Risk** | Every route needs a permission (deny-by-default). Records are loaded by `companyId` and checked against branch scope (e.g. `billing.service.ts:95`, `quote.service.ts:314`). Write permissions are checked in services, not routes (AUD-003); no row-level security (AUD-015); payment replay before the permission check (AUD-023) |
| A01 Privilege escalation | Mitigated | Role definitions and assignments require holding the granted permissions company-wide (`iam.service.ts` `canDelegate`); ready-made roles use the same path; demo sessions cannot touch users, roles, passwords or companies (tested) |
| A02 Cryptographic failures | Good | scrypt password hashes; AES-GCM for TOTP secrets; hashed refresh tokens; TLS by Vercel and Neon; secrets only in Vercel environment variables |
| A03 Injection (SQL) | **None found** | 92 raw queries, all parameterised tagged templates; 0 `*RawUnsafe` (AUD-029) |
| A03 Injection (XSS) | Low risk | React escaping; 2 `dangerouslySetInnerHTML`: a constant theme script (`app/[locale]/layout.tsx:46`) and a server-generated QR code SVG (`SignInForm.tsx:117`); API CSP via helmet |
| A04 Insecure design | **Weak** | Writable passwordless demo on the production installation (AUD-001); serverless rate limiting has no effect (AUD-004) |
| A05 Misconfiguration | **Weak** | `AUTH_SETUP_TOKEN` still active with no owner account (AUD-016); production secrets also targeted at previews (AUD-027); CORS limited to the web origin (good) |
| A06 Vulnerable components | Low on deployed surface | 41 advisories in the production tree, mostly the Expo toolchain; `unzipper` (via exceljs) unreachable at runtime (AUD-020) |
| A07 Identification and authentication | Good | Built-in sign-in requires an authenticator code (TOTP) with replay protection; lockout after 5 failures stored in the database; 10-minute access tokens; rotating refresh tokens with reuse detection; JWT algorithm pinned (`identity/tokens.ts`) |
| A08 Integrity | Good | Immutable audit log, journals and payments enforced by the database; migrations reviewed as SQL |
| A09 Logging and monitoring | **Weak** | Structured logs exist, but there's no monitoring or alerting, and Vercel Hobby keeps logs for 1 hour (AUD-008) |
| A10 SSRF | Not applicable | No user-controlled outbound URLs found |
| CSRF | Mitigated | Next.js server actions check Origin; sign-out checks Origin (browser test "Sign-out cannot be triggered cross-site") |
| Session management | Good | Encrypted httpOnly cookie; tokens never reach the browser |
| File upload | Good | Size limits; images re-encoded with `sharp` and a pixel limit; served as PNG/JPEG with `nosniff` |
| Multi-tenant / branch restrictions | **Risk** | Application-enforced only; 60 copies of the branch check (AUD-011) |
| Secrets in repository | None found | `.env.example` only; this audit did not print or copy any secret |

## Issues to fix before real data
1. AUD-001: separate the demo installation; `ENABLE_DEMO_MODE=false` where real data lives.
2. AUD-016: create the owner, then delete `AUTH_SETUP_TOKEN`.
3. AUD-004: shared-store rate limiting (or Vercel firewall rules).
4. AUD-003: declare write permissions on routes, and add a CI test.
5. AUD-008: error monitoring and log retention.
6. Independent security review or penetration test of the deployed system (**currently Not Verified**).
