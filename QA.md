# QA

Bugs and test status from the QA agent. Every bug has steps to reproduce, a
severity and an owner. When you fix one, change its status to **Fixed** and
add the commit; I'll check it and close it.

**Severity:** P0 = data leak, or sign-up / a core flow is blocked · P1 = a
feature is broken · P2 = visual or UX problem · P3 = polish.

**Owners:** components (UI) agent, backend agent, owner (needs a person: keys,
dashboards, decisions).

## Status by area

Last run 2026-12-21. **Signed-in testing is on hold (owner's call, 2026-12-21).** Real sign-up, posting, invites and roles in the browser aren't covered yet. To start: get Docker running, then `npm run db:local`. The database side of trip access is covered by `npm run test:access`.

| Area | Status | Notes |
| --- | --- | --- |
| Existing tests (`a1b2f36`) | pass | Unit 148/148, API 74/74, database rules pass, browser 13 + 1 skipped, build OK. |
| Lint | known errors | Was 52 errors / 8 warnings. The components agent has been fixing them since. Not blocking in CI. |
| Sign-up (signed out) | pass | Disabled placeholder form, no open redirect via `next=`. Labels: QA-006. Real sign-up: waiting on Docker. |
| Flights | pass | Search, booking links, fares (exact and nearby month), filters, errors. |
| Community | pass (placeholder) | Signed out it's a clearly marked placeholder. Posting needs sign-in (waiting on Docker). |
| Recommendations | pass | Ideas list, error message when the API fails. |
| Budget | pass | Budget, expenses, left / over budget, reload. Two "Amount" fields: QA-010. |
| Settings | pass | Theme and units remembered, export, delete with confirm. |
| Who can access which trips | **1 P0** | 55/57 adversarial checks hold (`npm run test:access`). Leak: QA-001. |
| Every page, phone + desktop, light + dark (signed out) | pass, 2 bugs | 33 pages × 4: no errors, no sideways scrolling, no console errors, dark mode applied everywhere. QA-002, QA-003. |
| Accessibility (axe, WCAG 2.1 AA) | 3 bugs | No contrast failures in either theme. QA-006, QA-007, QA-008. In CI now: `e2e/a11y.spec.mjs` fails on new ones. |
| Page speed (production build, mobile throttling) | 3 bugs | Most pages paint in ~0.7 s. QA-004, QA-005, QA-009. |

How to re-run: `SWEEP=1 npx playwright test e2e/sweep.spec.mjs` (screenshots + axe → `test-results/sweep/`). For speed: build and start with keys blank, then `node e2e/perf/measure.mjs http://localhost:3220`.

## Open bugs

### QA-001 · P0 · backend · Stop notes and booking details are readable by anyone on public trips

**Fixed** 2026-12-21 (backend), in `20261222002830_private_stop_fields.sql` and `lib/sync.js`; waiting for QA to check. The fields moved to `trip_item_private`, which only the trip's members can read. Found 2026-12-21 by `npm run test:access` (`e2e/access/trip-access.mjs`).

`lib/sync.js` `itemRow()` saves the whole local stop as `trip_items.place`, including `note`, `notes`, `booked` and `bookedVia`. Anyone, signed out included, can read `trip_items` for a public trip, and followers can for a followers-only one. View links strip exactly those four fields (`trip_by_share_link`), so they're meant to be private, but the table hands them out anyway.

Steps:
1. Signed in as Ana, add a stop to a trip, give it a note ("door code 4821") and mark it booked, then make the trip public.
2. Signed out, with only the publishable key: `GET {SUPABASE_URL}/rest/v1/trip_items?trip_id=eq.<trip id>&select=place`.
3. The note and booking reference are in the reply. Expected: they aren't.

Fix ideas (backend's call): keep those fields out of `place` and in a column or table only members can read, or strip them on save and keep them in `trip_data`. The UI shouldn't need to change. Once fixed, `npm run test:access` passes, and I'll make its CI step blocking.

### QA-002 · P3 · components · Privacy and terms show raw `#` headings on Windows checkouts

Open. `components/LegalDoc.js` splits the markdown on `"\n"`. On a Windows checkout (`core.autocrlf=true`) the files have CRLF, so each line ends in `\r`, and the heading regex `^(#{1,4})\s+(.*)$` stops matching. Headings show as "# Privacy Policy", "## The short version". Linux builds (Vercel) get LF, so the live site is probably fine.

Steps: on Windows, `npm run dev`, open /privacy. Expected: headings. Fix: split on `/\r?\n/`.

### QA-003 · P2 · components · Route page: city card squeezes its text into a narrow column on phones

Open. On /trips/[trip]/route at phone width (Pixel 7, 412 px), the city card keeps "Open Lisbon days" beside the text. The dates and "Three days, 1 planned. No place to stay added yet." wrap two words per line. Expected: the button goes under the text on narrow screens. Screenshot: run the sweep, see `test-results/sweep/mobile/light/trip_route.png`.

### QA-004 · P2 · components · `/` is blank until JavaScript loads, then redirects

Open. `app/page.js` is a client component that returns `null` and calls `router.replace()` in an effect. With mobile throttling, the first paint is at ~2.6 s (other pages ~0.7 s), and visitors then pay for a second page load. Idea: an inline `<script>` that does `location.replace` before paint, or render /trips/new's content at `/` and send returning visitors on from there.

### QA-005 · P2 · components · `/trips` sends no HTML from the server

Open. The server response for /trips has no visible text, not even the header and footer, so first paint waits for JavaScript (~2.7 s with mobile throttling, others ~0.7 s). Expected: the page shell (header, heading, footer) renders on the server and the trip cards fill in after.

### QA-006 · P2 · components · Form fields without labels (screen readers can't name them)

Open. Found by axe (critical).
- /login and /signup when accounts aren't set up: the disabled placeholder form in `components/AuthPage.js` has `<label>`s with no `htmlFor` and inputs with no `id`.
- /trips/[trip]/import-export: the hidden file `<input>` (line ~71) has no label. Give it `aria-label="Open a trip file"`, or `aria-hidden` plus `tabIndex={-1}`, since the visible "Choose a file" button opens it.

### QA-007 · P3 · components · Accessible names that don't match the visible text

Open. axe `label-content-name-mismatch` (serious). Voice-control users say what they see, and it doesn't match:
- /trips and the home trip card: day buttons have `aria-label="Open Day 1, Sun, Jan 10"` but show different text.
- /trips/new: the Depart / Return buttons use `aria-labelledby="sdep-l"` / `"sret-l"` while showing "Pick a day" or the date.
Fix: start the accessible name with the visible text, or drop the aria-label.

### QA-008 · P3 · components · A link on the Today page looks like plain text

Open. axe `link-in-text-block` (serious): the "Day 1" link (`.text-link`) on /trips/[trip]/today is only 2.64:1 against the surrounding text, with no underline. Add an underline.

### QA-009 · P3 · components · Community page blocks the main thread a little too long on phones

Open. Total blocking time 227 ms with mobile throttling, against Lighthouse's 200 ms line. Everything else is under it. Signed out, so this is the placeholder page.

### QA-010 · P3 · components · Two fields called "Amount" on the Budget page

Open. The expense form's Amount and the currency converter card's `aria-label="Amount"` have the same name, which is confusing with a screen reader. Suggest "Amount to convert" for the converter.

## Requests

_None yet._

## Closed

_None yet._
