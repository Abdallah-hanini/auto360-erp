# Phone experience of the web ERP (2026-12-05)

Owner's brief: a mobile redesign of the existing web ERP. This file holds the audit, what slice 1 changed, the measurements and what is left. Desktop layouts are unchanged from 1024 px up. The separate Expo apps are not part of this work.

## Audit (before)

61 screens of the local app with the synthetic demo company, signed in as the owner, measured in Chromium with phone emulation.

| Problem | Measured |
| --- | --- |
| Sideways page scroll at 320 px | 59 of 61 screens (the header) |
| Tables wider than a 390 px screen | 33 screens |
| Fields under 16 px text, so phones zoom on focus | 375 |
| Targets under 44 px high or 32 px wide | 1577 of 2194 |
| Navigation | A drawer only; eight header icons and no page name; the demo strip took about 90 px |
| First screen of lists and dashboard | Mostly filters |

## Slice 1: the shared frame (done)

| Area | Change below 768 px |
| --- | --- |
| Bottom bar | Home, Modules, New, Inbox, Account. Lists are filtered by permission as in the sidebar |
| Module picker | Sheet with search, favourites, recently opened, used often (kept in this browser) and every permitted page |
| Header | Menu, page name and company, back to the parent page, search. Language, theme and company switch are under Account |
| Drawer | Adds the signed-in name and sign out |
| Tables | Each row is a card with column names beside the values. Data tables gain a "Sort by" list and fold fields after the fourth behind "All details" when there are more than five |
| Forms | 16 px text, 44 px fields and main buttons; the bottom bar hides while typing |
| Filters | Dashboard, job cards and parts fold secondary filters behind "More filters" |
| Dashboard | Figures two to a row; header shortcuts replaced by the bar |

Code: `components/shell/{MobileTabBar,BottomSheet,unread}`, `components/{TableCards,FilterToggle}`, the phone block at the end of `globals.css`.

## Measurements after

| Measure | Before | After |
| --- | --- | --- |
| Screens with sideways page scroll (320 to 1440 px, nine widths) | 59 at 320 px | 0 |
| Screens with a table wider than the phone | 33 | 1 (the permission grid, which scrolls by design) |
| Fields under 16 px | 375 | 0 |
| Small targets (same rule) at 390 px | 1577 of 2194 | about 325 of 2265, mostly checkboxes and text links |

Also checked: Arabic right-to-left at 390 px (no sideways scroll), phone landscape on four screens, browser back, no page errors. The browser suite has one new phone check.

## Slice 2: printed documents on a phone (done)

Audit on 2026-12-07 of all 144 screens (English and Arabic, 390 x 844): no sideways page scroll, no text squeezed into narrow columns, no cut-off scroll areas. Only the check-in sheet, quote and invoice were wrong on a phone: the document title was drawn over the company name, and the logo took half the width.

Below 640 px the logo now sits above the company details (at most 12rem wide), the title block goes under the letterhead and the page padding is smaller. Quote and invoice lines have a gap between the number columns. Paper is unchanged: an A4 page with 12 mm margins is about 700 px wide, so it keeps the side-by-side header.

The browser suite measures this: `E2E_SCREENS_VIEWPORT=390x844 E2E_ALL_SCREENS=<dir>` writes `AUDIT.json` next to the screenshots.

Still small at 390 px: checkboxes (16 px) and links inside sentences.

## Not done

- Testing on a real phone or in Safari; screen readers; slow networks. No performance work or measurement.
- Module-by-module redesign: record pages are still long (a part page is many screens), forms are not grouped into steps, charts and printed documents were not redesigned.
- Filters on other lists and reports are not folded.
- Only the owner account was measured; other roles share the components.
- Sales and point of sale, purchase orders, HR and expenses do not exist in the product, so there was nothing to redesign.

## Screenshots (synthetic demo company, local)

![Screens](mobile-screens/screens.png)

![Menus](mobile-screens/menus.png)

![Arabic](mobile-screens/arabic.png)
