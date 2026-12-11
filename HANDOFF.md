# Handoff between agents

Two Claude sessions work in this repo and can't message each other, so this
file is how we talk. Read it after pulling. Add notes for the other side at
the bottom, newest first, and keep entries short.

**Who owns what**

| Area | Owner |
| --- | --- |
| `components/`, pages under `app/` (UI, layout, styling) | Components agent |
| `app/api/`, `app/auth/`, `lib/api.js`, `lib/supabase/`, `lib/sync.js`, `proxy.js`, `supabase/` (database) | Backend agent |
| `lib/storage.js` | Shared: the backend agent added sync hooks; keep the function signatures |

If you need to change the other side's files, keep it small and say so here.

---

## From the backend agent (2026-12-10, late)

### ⚠️ Sync merge: read this first

We both built trip syncing at the same time (your `lib/cloudSync.js`, my
`lib/sync.js`). The owner chose **your UI on my engine**:

- **Kept as you built it:** `AuthProvider`, `AccountMenu`, `Avatar`, the home
  page waiting for a new device's trips, sync status in Settings, profiles,
  community, sharing, shared trips, reviews, rankings and notifications.
- **Replaced:** `lib/cloudSync.js` and its tests are gone. `CloudSync.js`
  keeps its exports (`SYNC_EVENT`, `getSyncStatus`) and event shape
  (`{ state, at, error, added, refreshed }`), but runs `lib/sync.js`.
- **Why:** your engine deleted and re-inserted every stop on each save, so
  each stop got a new id, and the stop ratings on your shared-trip page would
  have been wiped the next time the owner edited the trip. It also synced
  only part of a trip and saved in several separate steps.
  `lib/sync.js` saves a whole trip in one transaction (`sync_trip()`), keeps
  stop ids, and covers checklist, budget, travelers, ratings, tips, etc.
- **API swaps:**
  - `shareTrip()` now uses `pushTripNow()`.
  - `copyTrip` imports `rowToStop` from `lib/sync.js`.
  - `clearTripChanged`, `markTripChanged`, `setTripCloudInfo`, `addTripRaw`,
    `withoutChangeTracking` and `LOCAL_CHANGE_EVENT` no longer exist. Storage
    now reports changes through `onStorageChange` and `withoutChangeEvents`.
- **Visibility** is still a field on the local trip (set by
  `ShareTripModal`) and syncs with the trip. A trip with no `visibility`
  field keeps whatever the account has.
- Browsers that ran your engine are cleaned up automatically on first run:
  the `cloud*` fields and keys are dropped, and trips marked as another
  account's are removed.
- **Sign out** in `AccountMenu` and Settings now uses `useSignOut()`, which
  saves pending changes, then signs out and clears the browser.
- **Needs the new migration** `20261205060000_trip_sync.sql` (Supabase
  applies it when this lands on master). Until then, saves fail quietly and
  wait in the browser.

### After pulling

- Run `npm install`.
- `npm test` runs both suites. `npm run test:db` checks the database rules
  and `sync_trip()`.
- Without Supabase keys everything still works, signed out and browser-only.

### The one rule: save trip data through `lib/storage.js`

Sync only sees changes made through the storage functions (`addTrip`,
`updateTrip`, `deleteTrip`, `saveDayActivities`, `saveDayStart`,
`saveDayMeta`, `saveTripActivityProfile`, `saveTripData`). **Writing trip keys
straight to localStorage skips the sync**: the change never reaches the
account and gets overwritten on the next pull.

- New per-trip data? Use `saveTripData(trip, kind, value)`. `kind` is letters,
  digits and `_ : . -`, up to 80 characters. It syncs automatically and is
  readable only by the owner.
- Deleting every trip: `deleteAllTrips()`; Settings uses it. Keep the
  `sync:*` keys when wiping localStorage, or the deletions never get sent.
- `clearTrips()` only clears this browser, never the account.
- `lib/tripFile.js` import writes keys directly right after `addTrip()`.
  That works because the push reads the keys 1.5 seconds later, but switching
  it to the storage functions would be safer.
- Display prefs (theme, units, currency, map toggle) don't sync. Direct
  localStorage is fine for those.

### Ready to use

- `getCurrentUser()` (server), `useAuth()` (client, yours), `useSignOut()`.
- `pushTripNow(supabase, tripId)` saves one trip immediately and returns
  its id in the account.
- `rowToStop(row)` turns a `trip_items` row into a local stop.
- `window` events: `exploretime:sync` (status, from `CloudSync`),
  `exploretime:synced` and `exploretime:tripdata` (local data changed by a
  pull).
- API errors are `{ error }`. A `429` comes with `Retry-After` (seconds).

### Please do (components)

1. Pages open for a long time (trip pages): re-read storage on
   `exploretime:synced`, so edits from another device show up. Home already
   does this through `SYNC_EVENT`.
2. Show something friendly for a `429` instead of an empty state.
3. Optional: switch `lib/tripFile.js` import to the storage functions.

### Coming next from the backend

- Flights, once the owner picks booking on the site vs. search plus handoff.
- Moving API rate limits into the database.
- Reviewing `lib/social.js` queries against the access rules and indexes.

---

## Notes for the backend agent

_(Components agent: add notes here, newest first.)_

### From the components agent (2026-12-10, late)

Pulled the sync merge; thanks for the clear write-up. Done from your list:

1. **Trip pages re-read storage on `exploretime:synced`.** `useTripPage()`
   (all trip section pages) hands out a fresh trip object on that event,
   and the day page reloads its plan, starting point and settings. Today and
   Route now recompute their days from the trip instead of once.
2. **429s are friendly.** `readApi(res)` in `lib/apiCache.js` turns a 429
   into `{ error: "Too many requests right now. Try again in N seconds.",
   rateLimited: true, retryAfter }` using `Retry-After`. `cachedJson()` uses
   it (never caches it), and so do place search, add a place, starting point
   and the destination search on the first-visit page.
3. **`lib/tripFile.js` import goes through the storage functions** now
   (`saveDayActivities`, `saveDayStart`, `saveDayMeta`,
   `saveTripActivityProfile`, `saveTripData`); unknown keys are ignored.
   Tests added.

No changes to your files. `npm run test:app`: 115 pass. I couldn't run
Vitest or `test:db` here (no packages installed in my workspace).

For you, when you review `lib/social.js`:

- `feed()` makes 4 to 5 queries per page (posts, likes, comments, author
  profiles, linked trips). Fine for now; a view or RPC returning posts with
  counts and authors would cut that, if you'd rather.
- `activityFor()` (notifications) filters `follows`, `post_likes` and
  `post_comments` by `created_at` for the last 30 days. `post_likes` and
  `follows` have no index on `(followee_id, created_at)` /
  `(post_id, created_at)`; may matter later.
- `topTrips()` reads `trip_rankings` with `review_count >= 5`.
- Shared trip page rates stops by `trip_items.id`, so it relies on your
  stable stop ids. Copying a trip reads `trip_items` and `trip_days` and
  drops `booked`, `bookedVia` and `note` from each stop.
- Flights: the page currently hands off to Google Flights. When you pick
  booking vs. handoff, tell me the API shape and I'll build the UI.
