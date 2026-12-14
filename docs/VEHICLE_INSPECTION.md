# Full vehicle inspection report (WMS-030)

Owner's request (2026-12-14): a detailed inspection report like the pre-purchase reports Qatar
customers know, in Arabic and English, that the workshop can print and send to the customer.

Owner's decisions (2026-12-14):

- It is **separate from the check-in checklist**. Every job keeps the quick 14-point check-in
  (WMS-003). The full report is optional, one per job, for pre-purchase, periodic or on-request
  inspections.
- **Print/PDF and a private share link**, both.
- The **clickable body diagram and paint-thickness readings** are in the first version.

## What it records

| Part | Content |
|---|---|
| Sections | 8: electrical system, air conditioning, body and paint, chassis and frame, suspension and steering, engine and transmission, safety, road test |
| Check points | 81, each with an English and an Arabic name |
| Rating per point | Very good · Good · Needs repair · Not available (the car does not have it, or it cannot be tested) |
| Findings | Ready-made findings per point, in both languages (for example "Repainted", "Oil leak from valve cover gasket"); tick any that apply. Free note per point |
| Readings | Paint thickness in µm for the 13 body panels; engine health in % |
| Notes | Important notes, normal wear and tear, other notes (whole report); one note per section |
| Photos | Per check point, re-encoded with metadata removed (like job photos); up to 120 per report |
| Odometer | km at inspection |

The catalogue (sections, points, findings and their translations) lives in one place:
`packages/validation/src/inspection.ts`. Clients only render what the API returns.

### Consistency rules (checked in the browser, the API and the database)

- A finding belongs to its point; each finding at most once.
- "Very good" and "Not available" carry no findings (a finding means something is not very good).
- "Needs repair" needs at least one finding or a note.
- Paint readings only on body panels; a percentage only on the engine-health point, 0–100.
- **Completing** needs every point rated. After that the report is a fixed record: the database
  refuses any change or deletion of the report, its points, notes and photos (triggers), whatever
  the caller. A draft is never deleted either.

## Score and grade

Defined in `summarizeRatings` (`packages/validation/src/inspection.ts`) and in
`docs/KPI_DICTIONARY.md`. Points: very good 100, good 60, needs repair 0; "not available" is left
out. The score is the average over the rated points, one decimal. Grades: A+ ≥ 95, A ≥ 88,
B+ ≥ 80, B ≥ 70, C ≥ 60, D ≥ 50, F below. Each section has its own score and grade the same way.
The overall score and grade are stored when the report is completed.

**Assumption (owner may change):** these weights and grade limits are a starting point, not an
industry standard. Changing them changes new reports only; completed reports keep their stored score.

Paint thickness bands are a hint for the inspector, never a rating by themselves: up to 160 µm
original, above that thicker than usual, from 200 likely refinished, from 400 likely filler.

## Who may do what

| Action | Who |
|---|---|
| See the report | Anyone with workshop job access at the job's branch |
| Start, record, add/remove photos, complete | The job's managers (`workshop.job.manage`) or a technician assigned to the job (`workshop.job.work`), while the job is open and the report is a draft |
| Create or switch off share links | Workshop managers only, completed reports only |

Every change is audited; starting, completing, sharing and switching off a link appear on the job's
timeline.

## Sharing with the customer

- A manager creates a link valid for 1–180 days (default 30). The link is shown **once**; only the
  SHA-256 of its 256-bit random token is stored, so nobody can read it back from the database.
- Anyone holding the link can open the report without signing in at `/{en|ar}/r/{token}`, in either
  language, and print it. The page shows the workshop, the vehicle, the results and photos; **no
  customer name or phone, no staff data, no share list**.
- A link can be switched off at any time; switched off links cannot be switched back on (database
  trigger). Unknown, expired and switched-off links all answer the same "not available".
- The public page and its photos are not indexed (`noindex`), not cached, and sent with no referrer.
  The API's general rate limit applies.

## Screens

- Job card: "Full inspection report" card (start, continue, or open with score and grade).
- `/jobs/{id}/inspection`: the recording form (draft) with the live body diagram and the photo
  panel; afterwards the report with share links.
- `/jobs/{id}/inspection/print`: A4 printout with the letterhead (print or Save as PDF).
- `/{locale}/r/{token}`: the customer's page.

## API

| Method | Path | |
|---|---|---|
| GET | `/companies/{c}/jobs/{j}/full-inspection` | the report (staff view) |
| POST | `/companies/{c}/jobs/{j}/full-inspection` | start |
| PUT | `/companies/{c}/jobs/{j}/full-inspection` | save the draft (replaces all results; optimistic version) |
| POST | `…/full-inspection/complete` | complete |
| POST / GET / DELETE | `…/full-inspection/photos[/{photoId}]` | photos |
| POST | `…/full-inspection/shares` | create a link (token returned once) |
| POST | `…/full-inspection/shares/{id}/revoke` | switch a link off |
| GET | `/public/inspection-reports/{token}[/photos/{id}]` | the customer's copy (no sign-in) |

Database: migration `20261220090000_vehicle_inspection_report` (schema `workshop`, tables
`vehicle_inspection`, `vehicle_inspection_point`, `vehicle_inspection_section_note`,
`vehicle_inspection_photo`, `vehicle_inspection_share`).

## Not in this version

- Correcting a completed report (a new report on a new job is the way for now).
- Tyre tread depth per tyre and fault codes as structured data (they go in the point's note).
- Sending the link by SMS or WhatsApp from the system (staff copy it).
- The customer mobile app showing reports.
