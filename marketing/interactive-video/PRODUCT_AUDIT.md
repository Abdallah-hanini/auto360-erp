# Product audit for the campaign (2026-12-04)

Source: this repository, `STATUS.md`, its tests, and the local app signed in through demo mode to
the synthetic company "Gulf Auto Care (demo data)". Status here means "works in this build on this
PC", not "released".

## Modules

| Area | State | In the film |
| --- | --- | --- |
| Executive dashboard, reports, trial balance, ledger | Works | Yes |
| Job cards, categories, appointments, bays, quality check, labour time | Works | Appointments, job board, job card |
| Quotes, job invoices, payments, credit notes | Works (from job cards) | Seen on the job card |
| Parts, categories, stock, transfers, special orders | Works | Parts, stock value |
| Suppliers, purchasing, supplier bills | Works | Supplier bills |
| Customers, vehicles, service history | Works | Named only |
| Users, roles, branches, audit | Works | No |
| Counter sale / point of sale, online payments | **Not built** (D-08, later phase) | No. The second path is "Stock & purchasing", not "Stock & sales" |
| Customer mobile app | Partial (sign-in and a home screen) | No |
| Manager mobile app | Foundation screen only | No |
| HR and payroll | Not featured; payroll decisions are open | No |
| SMS / WhatsApp reminders | Not built (D-09) | No |
| Tax | Configurable by the accountant; demo company uses a made-up demo rate | Not claimed |
| AI features, outside integrations | None claimed | No |

## Claims and their evidence

| Claim in the film | Evidence |
| --- | --- |
| Parts issued to a job are recorded as stock movements | `apps/api/test/job-parts.int.test.ts` (issue posts stock out and journal); movement numbers visible on the captured job |
| The job carries its quote, invoice and payments | `apps/api/test/billing.int.test.ts` |
| Dashboard figures are computed from posted journals | Stated by the dashboard itself; `reporting.int.test.ts` |
| Stock value is checked against the ledger | Stock value screen shows the comparison |
| A trial balance that shows debits equal credits | Trial balance screen |
| Bookings by day with free bays | `appointments.int.test.ts` |

## Routes the film links to

Under `/{locale}/c/{companyId}`: `/` (dashboard), `/reports`, `/trial-balance`, `/jobs`,
`/appointments`, `/parts`, `/stock`, `/supplier-bills`. A unit test checks each page exists; the
browser checks open each one after sign-in. Access is enforced by the pages and the API.

## Demo data

All pictured names, plates, phone numbers and amounts are synthetic, from
`scripts/demo-showcase.cjs`. Each picture carries a "Demo data" label. The figures are not results
of any real business and no growth or savings claim is made. The dashboard is pictured for
completed months (January to November), because a month a few days old compares misleadingly.

## Roles

Pictures were taken as the demo owner. The product has role-based access; role-specific chapters
were not made.
