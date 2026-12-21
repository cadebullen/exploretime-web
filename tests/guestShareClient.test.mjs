import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { addTrip, saveDayActivities, saveTripData } from "@/lib/storage";
import { shareTripLink, getGuestShare, revokeGuestShare, claimGuestShares, tripByShareLink, guestPlan } from "@/lib/shareLinks";
import { resetStorage, tripFields, stop } from "./setup/helpers.mjs";

beforeEach(resetStorage);

// Stand-in for the /api/guest-share routes.
function mockApi(handler) {
  const calls = [];
  globalThis.fetch = async (url, init) => {
    const body = init?.body ? JSON.parse(init.body) : null;
    calls.push({ url, method: init?.method ?? "GET", body });
    const [status, json] = handler(url, init?.method, body, calls.length);
    return new Response(JSON.stringify(json), { status });
  };
  return calls;
}

const tripWithStops = () => {
  const trip = addTrip(tripFields());
  const d = new Date(trip.startDate);
  const day = [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-");
  saveDayActivities(trip, day, [stop("ChIJa", "Morning", { note: "private note" }), stop("ChIJb")]);
  saveTripData(trip, "budget", { budget: 999 });
  return trip;
};

test("signed out: the first share uploads the plan, the next one refreshes it", async () => {
  const trip = tripWithStops();
  const calls = mockApi((url, method, body) =>
    body.token ? [200, { token: body.token, expiresAt: "2027-04-01T00:00:00Z" }]
      : [200, { token: "a".repeat(32), manageKey: "b".repeat(48), expiresAt: "2027-03-01T00:00:00Z" }]);

  const first = await shareTripLink(null, trip.id, { signedIn: false });
  assert.equal(first.guest, true);
  assert.match(first.url, /\/t\/a{32}$/);
  assert.equal(calls[0].body.plan.items.length, 2);
  assert.equal(JSON.stringify(calls[0].body).includes("999"), false, "no budget uploaded");

  const again = await shareTripLink(null, trip.id);
  assert.deepEqual(calls[1].body.token, "a".repeat(32));
  assert.deepEqual(calls[1].body.manageKey, "b".repeat(48));
  assert.equal(again.token, first.token, "same link");
  assert.equal(getGuestShare(trip.id).expiresAt, "2027-04-01T00:00:00Z");
});

test("a turned-off guest link is replaced by a new one on the next share", async () => {
  const trip = tripWithStops();
  localStorage.setItem(`guestShare:${trip.id}`, JSON.stringify({ token: "c".repeat(32), manageKey: "d".repeat(48), expiresAt: "2099-01-01" }));
  const calls = mockApi((url, method, body) =>
    body.token ? [404, { error: "That link no longer exists" }] : [200, { token: "e".repeat(32), manageKey: "f".repeat(48), expiresAt: "2099-02-01" }]);
  const link = await shareTripLink(null, trip.id);
  assert.equal(link.token, "e".repeat(32));
  assert.equal(calls.length, 2);
});

test("turning a guest link off forgets it here", async () => {
  const trip = tripWithStops();
  localStorage.setItem(`guestShare:${trip.id}`, JSON.stringify({ token: "c".repeat(32), manageKey: "d".repeat(48), expiresAt: "2099-01-01" }));
  const calls = mockApi(() => [200, { ok: true }]);
  await revokeGuestShare(trip.id);
  assert.equal(calls[0].method, "DELETE");
  assert.equal(getGuestShare(trip.id), null);
});

test("after sign-in, guest links of synced trips are claimed (same address)", async () => {
  const synced = tripWithStops();
  const notYet = addTrip(tripFields({ city: "Kyoto, Japan" }));
  localStorage.setItem(`sync:shadow:${synced.id}`, JSON.stringify({ id: "acct-1" }));
  for (const t of [synced, notYet]) {
    localStorage.setItem(`guestShare:${t.id}`, JSON.stringify({ token: "1".repeat(32), manageKey: "2".repeat(48), expiresAt: "2099-01-01" }));
  }
  const calls = mockApi(() => [200, { ok: true }]);
  await claimGuestShares();
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].body, { token: "1".repeat(32), manageKey: "2".repeat(48), tripId: "acct-1" });
  assert.equal(localStorage.getItem(`guestShare:${synced.id}`), null);
  assert.ok(localStorage.getItem(`guestShare:${notYet.id}`), "kept until that trip syncs");
});

test("a trip without dates can't be shared as a guest", () => {
  const t = addTrip({ destination: "Somewhere" });
  assert.throws(() => guestPlan(t.id), /dates/);
});

test("the shared-trip page reads live links first, then guest links", async () => {
  const calls = [];
  const sb = {
    rpc: async (name) => {
      calls.push(name);
      return { data: name === "guest_share_by_token" ? { guest: true } : null, error: null };
    },
  };
  assert.deepEqual(await tripByShareLink(sb, "a".repeat(32)), { guest: true });
  assert.deepEqual(calls, ["trip_by_share_link", "guest_share_by_token"]);
});
