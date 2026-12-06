# Car wash module: analysis and plan (2026-12-06)

Owner's brief: a complete car wash module inside AUTO360. The analysis below was written before building; what is built is listed under "Built so far".

## What the product already has

| Need | Today | Plan |
| --- | --- | --- |
| Customers, vehicles | `crm.customer`, `crm.vehicle` (one customer per vehicle, plate unique per company) | Reuse. Add a wash price class taken from the shop's paper sheet: saloon, small/medium 4x4, big 4x4, truck |
| Branches, users, roles, permissions | Present, enforced by the API | Reuse; add car wash permissions |
| Employees | No HR module: staff are users with roles | Assign users; no second employee record |
| Bays | `workshop.bay`, one job per bay | Reuse as wash stations (a bay gets a kind), so one place is never booked twice |
| Appointments | Branch hours, capacity, `workshop.appointment` linked to a job | Extend to link a wash order |
| Invoices, payments | `workshop.invoice` requires a job card and an approved quote | Extend so an invoice comes from a job **or** a wash order (database check: exactly one). Same numbers, payments and journals |
| Tax | Codes and dated rates set by the accountant | Reuse |
| Accounting | Posted, immutable journals | Reuse; the accountant chooses a car wash revenue account. No second ledger |
| Stock | Parts, weighted average cost, movements; issues require a job | Extend issues to a wash order; consumption posted once per order |
| Reports, export, notifications, audit | Present | Reuse |
| Point of sale, cash register, refunds of paid invoices | **Not present** | Not assumed; see below |
| Payroll | **Not present**; payroll law undecided (D-10) | Commissions can be calculated and reported, not paid |

## Design direction

A wash order is its own record with a short lifecycle, not a job card: job cards require inspection, a quote, the customer's recorded approval and a second person's quality check, which is too slow for a wash. Money and stock go through the existing invoice, payment, journal and movement records.

Lifecycle: waiting → assigned → washing (can pause) → quality check → ready → completed; cancelled from any state before washing ends. Every change records who, when and why.

New tables (schema `carwash`): service category, service, price per vehicle type, package and its services, consumption rule, order, order line (price frozen), order staff, status history, and later commission rule and commission entry.

## Slices

| Slice | Content | Done when |
| --- | --- | --- |
| 1 (built) | Services, packages, add-ons, prices by vehicle type; stations; wash order; live board made for phones | An order moves through every status, with permission, branch and concurrency tests |
| 2 (built) | Invoice and payment from an order | Journals balance; a repeated request pays once |
| 3 (built) | Consumables | Stock and ledger agree; completing twice deducts once |
| 4 (built) | Bookings on the calendar | No station or capacity conflict |
| 5 (built) | Commissions (report) | Each amount traces to a rule and an order |
| 6 (built) | Dashboard and reports | Figures reconcile to orders and ledger |
| 7 (built) | Loyalty points and promotions; prepaid products later | CW-4 |

## Decisions (owner, 2026-12-06)

| # | Question | Decision |
| --- | --- | --- |
| CW-1 | When must a wash be paid? | Before the car is handed back, as for jobs; the owner may release it unpaid with a reason |
| CW-2 | Who may approve a washed car? | Chosen per branch: no check, any washer, or a second person |
| CW-3 | Commissions | Calculated and reported only, traceable to each order; nothing posted or paid |
| CW-4 | Prepaid memberships, subscriptions, vouchers | Later, after the accountant sets the treatment of money received before service |
| CW-5 | Car wash invoice numbers | Their own series starting at 1: `CWI-<year>-000001` (restarts each year like the other series) |
| CW-6 | Who may discount | The company discount limit: above it a second person with pricing permission approves |

## Built so far

### Wash sheet (paper invoice layout)

`/car-wash/sheet`, blank or filled from a vehicle, laid out like the shop's paper car wash invoice, in English and Arabic on one A4 page. It records nothing: no number, no amount. The company name, logo, address and phone come from the company settings; the paper's e-mail line and services strip have no setting yet.

### Slice 1: catalog, stations, wash orders, board

- Migration `20261211090000_car_wash` (schema `carwash`; `workshop.bay.kind`; `crm.vehicle.wash_class`). The database enforces: allowed status changes, one active order per station, frozen prices and totals, history that cannot be edited, closed orders unchanged, second-person approval where the branch requires it.
- Permissions: `carwash.read`, `carwash.order.manage`, `carwash.order.work`, `carwash.order.qc`, `carwash.setup.manage`. The migration gives them to company administrators only; other roles get them on the roles screen.
- Screens: wash board, new order, order, history, services and prices, stations and quality rule.
- A branch with no saved rule uses "anyone washing or checking may approve".
- Not in this slice: registering a new customer and car inside the order screen (use Customers first), service categories, wash bookings.

### Slice 2: discount, invoice, payment, hand-over

- Migration `20261212090000_car_wash_billing`. A workshop invoice now comes from a job and quote **or** a wash order (database check). Same journals, payments, receipts, credit notes, aging and tax reports.
- The accountant chooses a **car wash revenue** account (Posting accounts) before the first invoice. The sales report shows car wash revenue when that account is not shared with labour or parts.
- Invoiced once the car is ready, or after an unpaid release. Priced from the order's frozen catalog prices with the company's sales tax on the invoice date.
- **Assumption:** a wash discounted to nothing (100 %, approved where above the limit) creates no invoice and no number, because there is no money to post. The order records the discount, reason and approver. Ask the accountant whether a zero invoice is required.
- Hand-over ("collect") needs a paid invoice or an allowed free wash; the database refuses otherwise.
- The invoice prints in the paper layout. Each service chooses its line on the paper (auto, body, jack, with or without grease); others are listed under "Other services".
- As for jobs, paid invoices cannot be refunded or credited yet.

### Slice 3: consumables

- Migration `20261213090000_car_wash_materials`. A company-wide car wash manager lists the parts (and quantity) each service uses. A package uses its own list plus the lists of the services it holds. Products must first exist as parts under Inventory.
- The list is frozen on the order when the car is taken in.
- Stock leaves the order's branch when the washing is **first** finished, at weighted average cost, posted Dr cost of parts sold, Cr inventory. A failed check and re-wash takes nothing more; a car cancelled before finishing takes nothing. The database allows one issue per order and part.
- Finishing never waits for stock. If the accounts are not chosen or free stock (on hand less workshop reservations) is short, the line stays "Not recorded" with the reason, and the counter records it later.
- **Assumptions:** consumables post to the same cost account as parts sold; one quantity per service for all vehicle sizes; extra product used on a cancelled or re-washed car is recorded as a stock adjustment. Please confirm with the accountant.
- Low stock uses the existing reorder levels.

### Slice 4: bookings

- Migration `20261214090000_car_wash_bookings`. Each branch sets wash hours and closed days; bookings start every 15 minutes and last the total of their services' minutes, rounded up.
- A booking always holds one wash station (chosen, or the first free one). The server checks under a lock, and the database refuses a station or car held twice.
- Move, cancel with a reason, mark "did not come" after the time, and on the day "Car arrived", which creates the wash order once at the prices of that moment.
- **Differs from the plan above:** bookings are their own table, not `workshop.appointment`, so workshop appointments and their bay capacity are unchanged.
- **Limits:** staff book for customers (no online booking by customers yet); a walk-in may be put on a station that has a booking later the same day, and the counter manages that; a booking does not check the car's workshop appointments; no reminder messages.

### Slice 5: commissions (report only, CW-3)

- Migration `20261215090000_car_wash_commissions`. Rules: a percentage or a fixed amount per service sold, for one service or for every service without its own; from today or later; only added, never edited (0 ends one).
- Earnings are written once, when the wash is completed (handed over or released), and never rewritten. Each line keeps the rule, the base, the line's commission and the share. Equal shares to the cent among the people on the order.
- Report: by person (washes, sent back, average minutes, amount) and each line with its working. A washer sees only their own.
- **Assumptions to confirm:** percentage is on the price after discount and before tax; a released unpaid wash earns; a later credit note or discount does not take commission back; a fixed amount is earned even on a free wash. Nothing is posted or paid.

### Slice 6: dashboard and reports

- Migration `20261216090000_car_wash_reports` (the export kind only). One endpoint, `GET wash-report`, serves the dashboard, the report screen and the Excel/CSV file; PDF is the browser's print.
- Operations count wash orders on the company's clock. Money counts posted wash invoices less credit notes, without tax, by posting date, and is compared with what those invoices put on the wash revenue account; entries from elsewhere are shown apart.
- Sales by service: each invoice spread over its services in proportion to price, to the cent. By person: equal shares among those who washed.
- Money needs financial reporting over every branch shown. Other people's figures need car wash setup or financial reporting; a washer sees only their own.
- Limits: at most a year per report; waiting time is from order to start; washing time includes pauses; station use counts only branches with wash hours set, against those hours; profitability deducts consumables only, not labour; filtered by service or person, whole-invoice figures (tax, discounts, consumables, ledger match) are left out.

### Slice 7: promotions, rewards and points

- Migration `20261217090000_car_wash_offers`. Three kinds: a promotion; a reward after a number of paid washes; a reward for points earned on money spent. Each takes a percentage off one service or the whole order. All terms are set by the company; none are built in.
- An offer works only after someone with pricing permission for the company, other than its author, approves it. Putting it on an order gives the order's discount with that approval; one discount per order, and a typed discount replaces an offer.
- Visits and points are a ledger that is only added to: earned when a wash is handed over paid, spent when the reward is used, returned if the order is cancelled or the offer comes off. A company-wide manager can correct a balance with a reason. Balances cannot go below zero.
- **Assumptions to confirm with the accountant:** unused visits and points are not booked as money owed to customers; the reward is recorded only as a discount when used.
- Limits: a car released unpaid earns nothing, even if paid later; a credit note does not take earned visits or points back (correct by hand); ending a reward programme stops spending its balances; no codes, messages to customers or balance on the printed invoice.
- **Not built (CW-4):** memberships, monthly subscriptions and vouchers, which take money before the service.

## Not claimed

Prepaid products (CW-4) are not built. Nothing here has been tried on a real phone, printer or in production.
