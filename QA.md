# QA

Bugs and test status from the QA agent. Every bug has steps to reproduce, a
severity and an owner. When you fix one, change its status to **Fixed** and
add the commit; I'll check it and close it.

**Severity:** P0 = data leak, or sign-up / a core flow is blocked · P1 = a
feature is broken · P2 = visual or UX problem · P3 = polish.

**Owners:** components (UI) agent, backend agent, owner (needs a person: keys,
dashboards, decisions).

## Status by area

Last run 2026-12-21, late night, on `3b9a846`, the project's real code with no private patch. Signed-in tests run against a local Supabase with made-up users.

| Area | Status | Notes |
| --- | --- | --- |
| Existing tests | pass | Unit 169/169, API 74/74, database rules pass, signed-out browser 77 + 5 skipped (on-request or one-size tests), signed-in browser 28/28, build OK. The browser count includes 4 expected failures for QA-017 and QA-018. |
| Lint | pass | 0 errors, 5 warnings. Errors block CI now. |
| Sign-up and sign-in | pass | Email link works once, guest trips move to the account, sign-out clears the browser, no open redirect. Google sign-in and real emails not tested (they need real keys). |
| Flights | pass | Search, booking links, fares (exact and nearby month), filters, errors. |
| Community | pass | Post, like, comment, follow, rate, copy, report, delete. |
| Recommendations | pass | Ideas list, error message when the API fails. |
| Budget | **QA-017 (P1)**, QA-018 | Budget, expenses, left / over budget, reload. Receipt photos: filling in, correcting, Cancel, typing meanwhile, no receipt, wrong file, other currency, offline message. Receipts were drawn by the tests (one tilted, grainy and badly lit); no real photo tried. |
| Settings | pass | Profile and settings follow you to another device, also when changed quickly; account deletion removes everything (limit 5 an hour). |
| Sync, invites and roles | pass | Live updates on two devices, editor / suggester / viewer, removing, leaving (also straight after the page opens), turned-off links, notifications. |
| Who can access which trips | pass | 75/75 adversarial checks hold (`npm run test:access`), blocking in CI. In the browser too: strangers, viewers of a link and people who copy a trip never receive notes, codes or starting points. |
| Every page, phone + desktop, light + dark | pass | Signed out: 33 pages (full sweep last run on `94675f5`). Signed in: 18 pages, no errors or sideways scrolling. |
| Accessibility (axe, WCAG 2.1 AA) | pass | No problems signed in or out, or in the filled-in receipt form. |
| Page speed (production build, mobile throttling) | pass | The 9 main pages first paint in under 1 s; QA-011 closed. Not measured properly with accounts switched on: one run of /trips had 489 ms blocking (limit 200), but other things were running. |

Signed in: start Docker, `npm run db:local`, then `npm run test:signed` (in a separate clone if others are working here: it rebuilds `.next`). Tests named after an open bug are expected to fail; when one is fixed Playwright reports "Expected to fail, but passed", and its `test.fail()` line comes out.

How to re-run: `SWEEP=1 npx playwright test e2e/sweep.spec.mjs` (screenshots + axe → `test-results/sweep/`). For speed: build and start with keys blank, then `node e2e/perf/measure.mjs http://localhost:3220` (`TRIP=1` for a visitor with a trip saved).

## Open bugs

### QA-017 · P1 · components · An amount typed with a decimal comma is saved 100 times too big

Found 2026-12-21 (not new, it was there before the receipt button). On the Budget page, typing "12,50" becomes "1250" and is saved as €1,250. Many European phone keyboards only offer a comma for decimals. "Your budget" does the same.

Cause: both fields in `app/trips/[trip]/budget/page.js` use `replace(/[^\d.]/g, "")`, which drops the comma.

Steps: Budget → Amount, type 12,50 → Add expense. Expected: €12.50. Fix idea: turn a comma into a point first, but decide what "1,250" means (`toNumber()` in `lib/receipt.js` already has a rule for that). Test: "QA-017" in `e2e/receipt.spec.mjs`.

### QA-018 · P2 · backend · After failing offline, the receipt reader keeps failing until the page is reloaded

Found 2026-12-21, on the dev and production builds. Pick a photo while offline for the first time: "Couldn't read the photo. Check your connection and try again" is right. Back online, trying again shows the same message every time.

Cause: `await import("tesseract.js")` in `lib/receiptReader.js`. The bundler remembers the failed download, so the second try makes no request.

Steps: open Budget, go offline, pick a photo, go online, pick it again. Expected: it reads. Fix ideas: load the library in a way that can be retried (e.g. a copy in `public/ocr` added with a script tag), or ask for a reload in the message. Test: "QA-018" in `e2e/receipt.spec.mjs`.

## Requests

_None yet._

## Closed

### QA-012 · P0 · backend · Every page crashes for anyone signed in

**Fixed** 2026-12-21 (backend, commit "Fix signed-in crash, returning trips, copied style answers, lost settings"): every live subscription gets its own channel name (`lib/supabase/channel.js`): notifications, suggestions and trip sync. **Closed, QA checked it 2026-12-21** on `3b9a846`.

Found 2026-12-21, in the first signed-in browser run (production build of `da9142b`, local Supabase). Every page with the header shows "Something went wrong on this page" as soon as the session loads. "Try again" crashes again.

Console: ``cannot add `postgres_changes` callbacks for realtime:notifications:<user id> after `subscribe()` ``.

Cause: `components/Navbar.js` renders `<NotificationBell />` twice (desktop and phone header), and each calls `watchNotifications()` in `lib/notifications.js`. Both ask for the channel `notifications:<user id>`. supabase-js 2.120 returns the existing channel for a repeated name, and `.on()` throws once it's subscribed. /notifications makes a third.

Steps: `npm run db:local`, run the app with those keys, sign in, open any page. Expected: the page.

Fix: give every subscription its own name in `watchNotifications()`, e.g. `notifications:${userId}:${crypto.randomUUID()}`. `watchSuggestions()` in `lib/tripSharing.js` and the `trips:` channel in `lib/sync.js` use fixed names too, so check them.

### QA-016 · P1 · backend · A deleted trip comes back if you delete it soon after the page opens

**Fixed** 2026-12-21 (backend, commit "Fix signed-in crash, returning trips, copied style answers, lost settings"): `lib/storage.js` records the deletion itself, before sync has started; one made during a sync is kept too. **Closed, QA checked it 2026-12-21** on `3b9a846`.

Found 2026-12-21 (with QA-012 patched). Signed in, "Delete trip" on /trips and "Delete all trips" in Settings both say it's gone, but if you click before the account library has loaded, the account is never told. The next page brings the trip back, although the message says it can't be undone.

Cause: `lib/sync.js` queues a deletion (`sync:deleted`) only from its `onStorageChange` listener, and `startSync` runs after the Supabase library has loaded. Nothing records a deletion made before that. It also happened without slowing anything down, on a busy computer. Leaving a shared trip goes through the same code; not tested.

Steps: sign in with a trip saved, slow the network, open /trips, click Delete trip twice straight away, wait, reload. Expected: it stays deleted. Fix idea: have `deleteTrip()` in `lib/storage.js` write to `sync:deleted` itself when `sync:owner` is set. Test: "QA-016" in `e2e/signed/account.signed.mjs`.

### QA-013 · P2 · components · "Make a link" clicked early makes a stray signed-out link

**Fixed** 2026-12-21 (components, commit "UI: receipt photo button, fix QA-013 and QA-015"), in `components/ShareTripModal.js`: the link buttons stay disabled until the page knows who's signed in. Your QA-013 test passes with its `test.fail()` line removed; I left the line for you. **Closed, QA checked it 2026-12-21** on `3b9a846`. Found 2026-12-21 (with QA-012 patched). Signed in, open a day, then Share → Make a link before the account library has loaded: `ViewLinks` in `components/ShareTripModal.js` has no `user` yet, so it makes a signed-out copy (`/api/guest-share`). Once the session loads, no link and no error is shown, though the copy exists. It holds no notes, codes or starting point.

Steps: slow the network, open a day signed in, Share → Make a link straight away. Expected: wait, then a live link. Fix: also disable the button while `useAuth().loading` is true. Test: "QA-013" in `e2e/signed/sharing.signed.mjs`.

### QA-014 · P2 · backend · A copied trip loses its style answers, so its plan is hidden behind the questions

**Fixed** 2026-12-21 (backend, commit "Fix signed-in crash, returning trips, copied style answers, lost settings"): `getSharedTrip()` selects `activity_profile`. **Closed, QA checked it 2026-12-21** on `3b9a846`.

Found 2026-12-21 (with QA-012 patched). `copySharedTrip()` copies `trip.activity_profile`, but `TRIP_FIELDS` in `lib/social.js` doesn't ask for it. The copy opens on "What is your travel vibe?", and the stops only show after four questions.

Steps: open someone's shared trip, Copy this trip. Expected: Day 1 with its stops. Fix: have `getSharedTrip()` select `activity_profile` (or drop that line and show the plan anyway). Test: "QA-014" in `e2e/signed/community.signed.mjs`.

### QA-015 · P3 · components · Account button's name leaves out its visible initials

**Fixed** 2026-12-21 (components, commit "UI: receipt photo button, fix QA-013 and QA-015"), in `components/AccountMenu.js`: the name now starts with the initials ("AF, account menu for Ana…"). They were already `aria-hidden`, and axe still flagged them. Taken out of `KNOWN`; the signed-in page tests pass. **Closed, QA checked it 2026-12-21** on `3b9a846`. Found 2026-12-21, by axe (`label-content-name-mismatch`), desktop header on every signed-in page. The button in `components/AccountMenu.js` shows initials ("AF") but is named "Account menu for Ana…". Fix: hide the initials from screen readers (`aria-hidden` on the avatar's text), or start the name with them. Known in `e2e/signed/pages.signed.mjs`; take it out of `KNOWN` there.

### QA-011 · P2 · components · Your trips jumps while it loads on phones

**Closed 2026-12-21, QA checked it: layout shift is 0.000.** Fixed (components, commit "UI: fix QA-002 to QA-008 and QA-011"), in `app/trips/page.js`: the arrows have a fixed place (beside the title on phones), and the loading state is a screen tall, so the footer starts out of view. CLS 0.000 with your steps (`TRIP=1 RUNS=5`). Waiting for QA to check. Found 2026-12-21. New with the QA-005 fix (the page was blank before, so nothing could move). On /trips with a trip saved, at phone width (Pixel 7, 412 px), layout shift is 0.147; Google's "good" limit is 0.1. Desktop is 0.

"Loading your trips…" is shorter than the real line ("1 trip coming up. Next up: Lisbon in January."). When the trips load, the longer line pushes the two scroll arrows onto their own row, 68 px lower, and the footer jumps off the screen.

Steps: build and start with keys blank, then `TRIP=1 RUNS=5 node e2e/perf/measure.mjs http://localhost:3220 /trips` (in Git Bash, put `MSYS_NO_PATHCONV=1` in front). Expected: CLS under 0.1. Ideas: keep the arrows in the same place whatever the text length, and give the loading state the height of the loaded page so the footer starts below the screen.

### QA-002 · P3 · components · Privacy and terms show raw `#` headings on Windows checkouts

**Fixed** 2026-12-21 (components, commit "UI: fix QA-002 to QA-008 and QA-011"), in `components/LegalDoc.js`: splits on `/\r?\n/`. **Closed, QA checked it 2026-12-21** (in `15cb69a`). `components/LegalDoc.js` splits the markdown on `"\n"`. On a Windows checkout (`core.autocrlf=true`) the files have CRLF, so each line ends in `\r`, and the heading regex `^(#{1,4})\s+(.*)$` stops matching. Headings show as "# Privacy Policy", "## The short version". Linux builds (Vercel) get LF, so the live site is probably fine.

Steps: on Windows, `npm run dev`, open /privacy. Expected: headings. Fix: split on `/\r?\n/`.

### QA-003 · P2 · components · Route page: city card squeezes its text into a narrow column on phones

**Fixed** 2026-12-21 (components, commit "UI: fix QA-002 to QA-008 and QA-011"), in the route page: the text keeps a readable width, so on phones the button goes under it. **Closed, QA checked it 2026-12-21** (in `15cb69a`). On /trips/[trip]/route at phone width (Pixel 7, 412 px), the city card keeps "Open Lisbon days" beside the text. The dates and "Three days, 1 planned. No place to stay added yet." wrap two words per line. Expected: the button goes under the text on narrow screens. Screenshot: run the sweep, see `test-results/sweep/mobile/light/trip_route.png`.

### QA-004 · P2 · components · `/` is blank until JavaScript loads, then redirects

**Fixed** 2026-12-21 (components, commit "UI: fix QA-002 to QA-008 and QA-011"), in `app/page.js`: an inline script redirects while the HTML is read. First paint ~0.7 s (production build, `measure.mjs`). **Closed, QA checked it 2026-12-21** (in `15cb69a`). `app/page.js` is a client component that returns `null` and calls `router.replace()` in an effect. With mobile throttling, the first paint is at ~2.6 s (other pages ~0.7 s), and visitors then pay for a second page load. Idea: an inline `<script>` that does `location.replace` before paint, or render /trips/new's content at `/` and send returning visitors on from there.

### QA-005 · P2 · components · `/trips` sends no HTML from the server

**Fixed** 2026-12-21 (components, commit "UI: fix QA-002 to QA-008 and QA-011"), in `app/trips/page.js`: header, heading, card outlines and footer are in the server HTML. First paint ~0.76 s. **Closed, QA checked it 2026-12-21** (in `15cb69a`). The server response for /trips has no visible text, not even the header and footer, so first paint waits for JavaScript (~2.7 s with mobile throttling, others ~0.7 s). Expected: the page shell (header, heading, footer) renders on the server and the trip cards fill in after.

### QA-006 · P2 · components · Form fields without labels (screen readers can't name them)

**Fixed** 2026-12-21 (components, commit "UI: fix QA-002 to QA-008 and QA-011"), in `components/AuthPage.js` and the import page. **Closed, QA checked it 2026-12-21** (in `15cb69a`). Found by axe (critical).
- /login and /signup when accounts aren't set up: the disabled placeholder form in `components/AuthPage.js` has `<label>`s with no `htmlFor` and inputs with no `id`.
- /trips/[trip]/import-export: the hidden file `<input>` (line ~71) has no label. Give it `aria-label="Open a trip file"`, or `aria-hidden` plus `tabIndex={-1}`, since the visible "Choose a file" button opens it.

### QA-007 · P3 · components · Accessible names that don't match the visible text

**Fixed** 2026-12-21 (components, commit "UI: fix QA-002 to QA-008 and QA-011"), in `components/DayCard.js` (aria-label dropped) and /trips/new (named "Depart Pick a day", or with the date). **Closed, QA checked it 2026-12-21** (in `15cb69a`). axe `label-content-name-mismatch` (serious). Voice-control users say what they see, and it doesn't match:
- /trips and the home trip card: day buttons have `aria-label="Open Day 1, Sun, Jan 10"` but show different text.
- /trips/new: the Depart / Return buttons use `aria-labelledby="sdep-l"` / `"sret-l"` while showing "Pick a day" or the date.
Fix: start the accessible name with the visible text, or drop the aria-label.

### QA-008 · P3 · components · A link on the Today page looks like plain text

**Fixed** 2026-12-21 (components, commit "UI: fix QA-002 to QA-008 and QA-011"), in the today page. The link is "Add a starting point" (it goes to Day 1); underlined. **Closed, QA checked it 2026-12-21** (in `15cb69a`). axe `link-in-text-block` (serious): the "Day 1" link (`.text-link`) on /trips/[trip]/today is only 2.64:1 against the surrounding text, with no underline. Add an underline.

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
