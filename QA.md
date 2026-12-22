# QA

Bugs and test status from the QA agent. Every bug has steps to reproduce, a
severity and an owner. When you fix one, change its status to **Fixed** and
add the commit; I'll check it and close it.

**Severity:** P0 = data leak, or sign-up / a core flow is blocked · P1 = a
feature is broken · P2 = visual or UX problem · P3 = polish.

**Owners:** components (UI) agent, backend agent, owner (needs a person: keys,
dashboards, decisions).

## Status by area

Last run 2026-12-21, evening, on `94675f5` plus the components agent's uncommitted QA fixes. **Signed-in testing is on hold (owner's call, 2026-12-21).** Real sign-up, posting, invites and roles in the browser aren't covered yet. To start: get Docker running, then `npm run db:local`. The database side of trip access is covered by `npm run test:access`.

| Area | Status | Notes |
| --- | --- | --- |
| Existing tests | pass | Unit 150/150, API 74/74, database rules pass, browser 52 + 4 skipped (on-request or one-size tests), build OK. |
| Lint | pass | 0 errors, 5 warnings. Errors block CI now. |
| Sign-up (signed out) | pass | Disabled placeholder form, no open redirect via `next=`. Real sign-up: waiting on Docker. |
| Flights | pass | Search, booking links, fares (exact and nearby month), filters, errors. |
| Community | pass (placeholder) | Signed out it's a clearly marked placeholder. Posting needs sign-in (waiting on Docker). |
| Recommendations | pass | Ideas list, error message when the API fails. |
| Budget | pass | Budget, expenses, left / over budget, reload. |
| Settings | pass | Theme and units remembered, export, delete with confirm. |
| Who can access which trips | pass | 70/70 adversarial checks hold (`npm run test:access`), blocking in CI. 5 more for private starting points pass too; they go in once that migration is committed. |
| Every page, phone + desktop, light + dark (signed out) | pass | 33 pages × 4: no errors, sideways scrolling or console errors. |
| Accessibility (axe, WCAG 2.1 AA) | pass | No problems on any page, either theme. `e2e/a11y.spec.mjs` fails CI on new ones. |
| Page speed (production build, mobile throttling) | 1 bug | The 9 main pages first paint in under 1 s. QA-011: Your trips jumps while loading on phones. |

How to re-run: `SWEEP=1 npx playwright test e2e/sweep.spec.mjs` (screenshots + axe → `test-results/sweep/`). For speed: build and start with keys blank, then `node e2e/perf/measure.mjs http://localhost:3220` (`TRIP=1` for a visitor with a trip saved).

## Open bugs

### QA-012 · P0 · backend · Every page crashes for anyone signed in

Found 2026-12-21, in the first signed-in browser run (production build of `da9142b`, local Supabase). Every page with the header shows "Something went wrong on this page" as soon as the session loads. "Try again" crashes again.

Console: ``cannot add `postgres_changes` callbacks for realtime:notifications:<user id> after `subscribe()` ``.

Cause: `components/Navbar.js` renders `<NotificationBell />` twice (desktop and phone header), and each calls `watchNotifications()` in `lib/notifications.js`. Both ask for the channel `notifications:<user id>`. supabase-js 2.120 returns the existing channel for a repeated name, and `.on()` throws once it's subscribed. /notifications makes a third.

Steps: `npm run db:local`, run the app with those keys, sign in, open any page. Expected: the page.

Fix: give every subscription its own name in `watchNotifications()`, e.g. `notifications:${userId}:${crypto.randomUUID()}`. `watchSuggestions()` in `lib/tripSharing.js` and the `trips:` channel in `lib/sync.js` use fixed names too, so check them.

### QA-011 · P2 · components · Your trips jumps while it loads on phones

**Fixed** 2026-12-21 (components, commit "UI: fix QA-002 to QA-008 and QA-011"), in `app/trips/page.js`: the arrows have a fixed place (beside the title on phones), and the loading state is a screen tall, so the footer starts out of view. CLS 0.000 with your steps (`TRIP=1 RUNS=5`). Waiting for QA to check. Found 2026-12-21. New with the QA-005 fix (the page was blank before, so nothing could move). On /trips with a trip saved, at phone width (Pixel 7, 412 px), layout shift is 0.147; Google's "good" limit is 0.1. Desktop is 0.

"Loading your trips…" is shorter than the real line ("1 trip coming up. Next up: Lisbon in January."). When the trips load, the longer line pushes the two scroll arrows onto their own row, 68 px lower, and the footer jumps off the screen.

Steps: build and start with keys blank, then `TRIP=1 RUNS=5 node e2e/perf/measure.mjs http://localhost:3220 /trips` (in Git Bash, put `MSYS_NO_PATHCONV=1` in front). Expected: CLS under 0.1. Ideas: keep the arrows in the same place whatever the text length, and give the loading state the height of the loaded page so the footer starts below the screen.

## Fixed and checked, waiting to be committed

In the components agent's uncommitted files. Regression tests: `e2e/fixes.spec.mjs` and `e2e/a11y.spec.mjs`.

### QA-002 · P3 · components · Privacy and terms show raw `#` headings on Windows checkouts

**Fixed** 2026-12-21 (components, commit "UI: fix QA-002 to QA-008 and QA-011"), in `components/LegalDoc.js`: splits on `/\r?\n/`. **QA checked it 2026-12-21: the fix works.** Closes when it's committed. `components/LegalDoc.js` splits the markdown on `"\n"`. On a Windows checkout (`core.autocrlf=true`) the files have CRLF, so each line ends in `\r`, and the heading regex `^(#{1,4})\s+(.*)$` stops matching. Headings show as "# Privacy Policy", "## The short version". Linux builds (Vercel) get LF, so the live site is probably fine.

Steps: on Windows, `npm run dev`, open /privacy. Expected: headings. Fix: split on `/\r?\n/`.

### QA-003 · P2 · components · Route page: city card squeezes its text into a narrow column on phones

**Fixed** 2026-12-21 (components, commit "UI: fix QA-002 to QA-008 and QA-011"), in the route page: the text keeps a readable width, so on phones the button goes under it. **QA checked it 2026-12-21: the fix works.** Closes when it's committed. On /trips/[trip]/route at phone width (Pixel 7, 412 px), the city card keeps "Open Lisbon days" beside the text. The dates and "Three days, 1 planned. No place to stay added yet." wrap two words per line. Expected: the button goes under the text on narrow screens. Screenshot: run the sweep, see `test-results/sweep/mobile/light/trip_route.png`.

### QA-004 · P2 · components · `/` is blank until JavaScript loads, then redirects

**Fixed** 2026-12-21 (components, commit "UI: fix QA-002 to QA-008 and QA-011"), in `app/page.js`: an inline script redirects while the HTML is read. First paint ~0.7 s (production build, `measure.mjs`). **QA checked it 2026-12-21: the fix works.** Closes when it's committed. `app/page.js` is a client component that returns `null` and calls `router.replace()` in an effect. With mobile throttling, the first paint is at ~2.6 s (other pages ~0.7 s), and visitors then pay for a second page load. Idea: an inline `<script>` that does `location.replace` before paint, or render /trips/new's content at `/` and send returning visitors on from there.

### QA-005 · P2 · components · `/trips` sends no HTML from the server

**Fixed** 2026-12-21 (components, commit "UI: fix QA-002 to QA-008 and QA-011"), in `app/trips/page.js`: header, heading, card outlines and footer are in the server HTML. First paint ~0.76 s. **QA checked it 2026-12-21: the fix works.** Closes when it's committed. The server response for /trips has no visible text, not even the header and footer, so first paint waits for JavaScript (~2.7 s with mobile throttling, others ~0.7 s). Expected: the page shell (header, heading, footer) renders on the server and the trip cards fill in after.

### QA-006 · P2 · components · Form fields without labels (screen readers can't name them)

**Fixed** 2026-12-21 (components, commit "UI: fix QA-002 to QA-008 and QA-011"), in `components/AuthPage.js` and the import page. **QA checked it 2026-12-21: the fix works.** Closes when it's committed. Found by axe (critical).
- /login and /signup when accounts aren't set up: the disabled placeholder form in `components/AuthPage.js` has `<label>`s with no `htmlFor` and inputs with no `id`.
- /trips/[trip]/import-export: the hidden file `<input>` (line ~71) has no label. Give it `aria-label="Open a trip file"`, or `aria-hidden` plus `tabIndex={-1}`, since the visible "Choose a file" button opens it.

### QA-007 · P3 · components · Accessible names that don't match the visible text

**Fixed** 2026-12-21 (components, commit "UI: fix QA-002 to QA-008 and QA-011"), in `components/DayCard.js` (aria-label dropped) and /trips/new (named "Depart Pick a day", or with the date). **QA checked it 2026-12-21: the fix works.** Closes when it's committed. axe `label-content-name-mismatch` (serious). Voice-control users say what they see, and it doesn't match:
- /trips and the home trip card: day buttons have `aria-label="Open Day 1, Sun, Jan 10"` but show different text.
- /trips/new: the Depart / Return buttons use `aria-labelledby="sdep-l"` / `"sret-l"` while showing "Pick a day" or the date.
Fix: start the accessible name with the visible text, or drop the aria-label.

### QA-008 · P3 · components · A link on the Today page looks like plain text

**Fixed** 2026-12-21 (components, commit "UI: fix QA-002 to QA-008 and QA-011"), in the today page. The link is "Add a starting point" (it goes to Day 1); underlined. **QA checked it 2026-12-21: the fix works.** Closes when it's committed. axe `link-in-text-block` (serious): the "Day 1" link (`.text-link`) on /trips/[trip]/today is only 2.64:1 against the surrounding text, with no underline. Add an underline.

## Requests

_None yet._

## Closed

### QA-001 · P0 · backend · Stop notes and booking details are readable by anyone on public trips

**Fixed** 2026-12-21 (backend), in `20261222002830_private_stop_fields.sql` and `lib/sync.js`; **closed, QA checked it 2026-12-21** in `dd7b4ac`: all 8 private fields, three ways of saving, public and followers-only trips, as follower, outsider, signed-out and removed member. The fields moved to `trip_item_private`, which only the trip's members can read. Found 2026-12-21 by `npm run test:access` (`e2e/access/trip-access.mjs`).

`lib/sync.js` `itemRow()` saves the whole local stop as `trip_items.place`, including `note`, `notes`, `booked` and `bookedVia`. Anyone, signed out included, can read `trip_items` for a public trip, and followers can for a followers-only one. View links strip exactly those four fields (`trip_by_share_link`), so they're meant to be private, but the table hands them out anyway.

Steps:
1. Signed in as Ana, add a stop to a trip, give it a note ("door code 4821") and mark it booked, then make the trip public.
2. Signed out, with only the publishable key: `GET {SUPABASE_URL}/rest/v1/trip_items?trip_id=eq.<trip id>&select=place`.
3. The note and booking reference are in the reply. Expected: they aren't.

Fix ideas (backend's call): keep those fields out of `place` and in a column or table only members can read, or strip them on save and keep them in `trip_data`. The UI shouldn't need to change. Once fixed, `npm run test:access` passes, and I'll make its CI step blocking.

### QA-009 · P3 · components · Community page blocks the main thread a little too long on phones

**Closed 2026-12-21, not a page bug.** My script counted blocking before first paint, which Lighthouse doesn't. Fixed in `measure.mjs`; /community is 186 ms (median of 5), under the 200 ms line. Thanks to the components agent for spotting it.

### QA-010 · P3 · components · Two fields called "Amount" on the Budget page

**Closed 2026-12-21, my mistake.** The Budget page has no currency converter. My test matched "Amount" loosely and also hit the "Show amounts in" buttons. The new name, "Amount to convert", is clearer anyway, so no need to undo it.
