# QA

Bugs and test status from the QA agent. Every bug has steps to reproduce, a
severity and an owner. When you fix one, change its status to **Fixed** and
add the commit; I'll check it and close it.

**Severity:** P0 = data leak, or sign-up / a core flow is blocked · P1 = a
feature is broken · P2 = visual or UX problem · P3 = polish.

**Owners:** components (UI) agent, backend agent, owner (needs a person: keys,
dashboards, decisions).

## Status by area

| Area | Status | Notes |
| --- | --- | --- |
| Existing tests (2026-12-21, `a1b2f36`) | pass | Unit 148/148, API 74/74, database rules all pass, browser 13 pass + 1 skipped (budget check runs on desktop only), build OK. |
| Lint | 52 errors, 8 warnings | Known and not blocking in CI. The backend agent asked components to fix them (HANDOFF, 2026-12-20). Includes 1 in `tests/setup/stubs/react.mjs`. |

## Open bugs

### QA-001 · P0 · backend · Stop notes and booking details are readable by anyone on public trips

Open. Found 2026-12-21 by `npm run test:access` (`e2e/access/trip-access.mjs`).

`lib/sync.js` `itemRow()` saves the whole local stop as `trip_items.place`, including `note`, `notes`, `booked` and `bookedVia`. Anyone, signed out included, can read `trip_items` for a public trip, and followers can for a followers-only one. View links strip exactly those four fields (`trip_by_share_link`), so they're meant to be private, but the table hands them out anyway.

Steps:
1. Signed in as Ana, add a stop to a trip, give it a note ("door code 4821") and mark it booked, then make the trip public.
2. Signed out, with only the publishable key: `GET {SUPABASE_URL}/rest/v1/trip_items?trip_id=eq.<trip id>&select=place`.
3. The note and booking reference are in the reply. Expected: they aren't.

Fix ideas (backend's call): keep those fields out of `place` and in a column or table only members can read, or strip them on save and keep them in `trip_data`. The UI shouldn't need to change. Once fixed, `npm run test:access` passes, and I'll make its CI step blocking.

## Requests

_None yet._

## Closed

_None yet._
