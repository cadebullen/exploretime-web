import { admin, makeUser, sampleTrip } from "../fixtures/seed.mjs";
import { NEW, TRIP, dayOne, expect, pickIdea, ready, saved, slowAccount, stops, test } from "./helpers.mjs";

const plan = (page) => page.getByRole("region", { name: /^Day 1,/ });

// Makes an invite link on the Travelers page and returns its address.
async function invite(page, role) {
  await page.goto(`${TRIP}/travelers`);
  await page.getByRole("radio", { name: new RegExp(`^${role}`, "i") }).check();
  await page.getByRole("button", { name: "Make an invite link" }).click();
  return page.getByLabel("Invite link").inputValue();
}
async function join(page, url) {
  await page.goto(url);
  await page.getByRole("button", { name: "Join Lisbon" }).click();
  await page.waitForURL(/\/day\/1/);
}

test("an editor joins by link, edits live, becomes a viewer, then is removed", async ({ open }) => {
  const [ana, ben] = await Promise.all([makeUser("Ana"), makeUser("Ben")]);
  const a = await open(ana, sampleTrip());
  const tripId = await saved(a, ana);
  const url = await invite(a, "edit");
  const b = await open(ben);
  await join(b, url);
  await expect(plan(b).getByText("Tram 28").first()).toBeVisible();
  await expect(b.getByText(/Shared with you, can edit/i)).toBeVisible();
  await dayOne(a);
  await pickIdea(b);
  await expect.poll(() => stops(tripId)).toContain(NEW);
  await expect(plan(a).getByText(NEW).first()).toBeVisible();

  await a.goto(`${TRIP}/travelers`);
  await a.getByLabel(new RegExp(`What ${ben.name} can do`)).selectOption("viewer");
  await expect(b.getByText(/Shared with you, can view/i)).toBeVisible();
  await expect(b.getByRole("button", { name: "Edit trip" })).toHaveCount(0);
  await expect(b.locator("#ideas-h")).toHaveCount(0);
  await a.getByRole("button", { name: "Remove" }).click();
  await expect(a.getByText("Just you so far.")).toBeVisible();
  await expect.poll(() => b.evaluate(() => JSON.parse(localStorage.getItem("trips") ?? "[]").length)).toBe(0);
  expect(await b.evaluate(() => JSON.stringify({ ...localStorage })), "nothing private left behind").not.toContain("SECRET");
});

test("a suggester's idea reaches the owner, who accepts it", async ({ open }) => {
  const [ana, ben] = await Promise.all([makeUser("Ana"), makeUser("Ben")]);
  const a = await open(ana, sampleTrip());
  const tripId = await saved(a, ana);
  const b = await open(ben);
  await join(b, await invite(a, "suggest"));
  await pickIdea(b, NEW, "Suggest");
  await expect(b.getByText(`Suggested ${NEW}`)).toBeVisible();
  expect(await stops(tripId)).not.toContain(NEW);
  await dayOne(a);
  await expect(a.getByText(`Add ${NEW} to Day 1`)).toBeVisible();
  await a.getByRole("button", { name: "Accept" }).click();
  await expect(plan(a).getByText(NEW).first()).toBeVisible();
  await expect(plan(b).getByText(NEW).first()).toBeVisible();
  await b.goto("/notifications");
  await expect(b.getByText(/accepted your suggestion for Lisbon/)).toBeVisible();
  await a.goto("/notifications");
  await expect(a.getByText(/joined Lisbon/)).toBeVisible();
  await expect(a.getByText(/suggested a change to Lisbon/)).toBeVisible();
});

test("an invite link that's turned off says so, and a member can leave", async ({ open }) => {
  const [ana, ben] = await Promise.all([makeUser("Ana"), makeUser("Ben")]);
  const a = await open(ana, sampleTrip());
  const tripId = await saved(a, ana);
  const url = await invite(a, "view");
  const b = await open(ben);
  await join(b, url);
  await b.goto(`${TRIP}/travelers`);
  await b.getByRole("button", { name: "Leave trip" }).click();
  await expect.poll(async () => (await admin.from("trip_members").select("user_id").eq("trip_id", tripId)).data.length).toBe(0);
  await a.getByRole("button", { name: "Turn off" }).first().click();
  await expect(a.getByText("Links that still work")).toHaveCount(0);
  await b.goto(url);
  await expect(b.getByText("The organizer turned this invite link off.")).toBeVisible();
  await expect(b.getByRole("button", { name: /^Join/ })).toHaveCount(0);
});

test("a view-only link shows the plan without private details, until it's turned off", async ({ open }) => {
  const ana = await makeUser("Ana");
  const a = await open(ana, sampleTrip());
  await saved(a, ana);
  await dayOne(a);
  await ready(a);
  await a.getByRole("button", { name: "Share", exact: true }).click();
  await a.getByRole("button", { name: "Make a link" }).click();
  const url = await a.getByLabel("Link", { exact: true }).inputValue();
  const guest = await open();
  const bodies = [];
  guest.on("response", async (r) => /54421/.test(r.url()) && bodies.push(await r.text().catch(() => "")));
  await guest.goto(url);
  await expect(guest.getByText("Tram 28").first()).toBeVisible();
  expect(bodies.join() + (await guest.content())).not.toContain("SECRET");
  await a.getByRole("button", { name: "Turn off" }).click();
  await expect(a.getByLabel("Link", { exact: true })).toHaveCount(0);
  await guest.reload();
  await expect(guest.getByRole("heading", { name: "This link doesn't work" })).toBeVisible();
});

test("QA-013: Make a link right after the page opens still makes a live link", async ({ open }) => {
  const ana = await makeUser("Ana");
  const a = await open(ana, sampleTrip());
  await saved(a, ana);
  await slowAccount(a);
  let guest = false;
  a.on("request", (r) => { if (r.method() === "POST" && r.url().endsWith("/api/guest-share")) guest = true; });
  await a.goto(`${TRIP}/day/1`);
  await a.getByRole("button", { name: "Share", exact: true }).click();
  await a.getByRole("button", { name: "Make a link" }).click();
  // The button waits for the account, then makes the live kind.
  await expect(a.getByLabel("Link", { exact: true })).toHaveValue(/\/t\/\w+/);
  expect(guest, "made a signed-out copy instead").toBe(false);
});

test("leaving a shared trip before the account library loads still leaves it", async ({ open }) => {
  test.setTimeout(120_000);
  const [ana, ben] = await Promise.all([makeUser("Ana"), makeUser("Ben")]);
  const a = await open(ana, sampleTrip());
  const tripId = await saved(a, ana);
  const b = await open(ben);
  await join(b, await invite(a, "edit"));
  await slowAccount(b);
  await b.goto("/trips");
  await b.getByRole("button", { name: "Leave trip" }).click();
  await b.getByRole("button", { name: "Leave trip" }).click(); // confirm
  await ready(b);
  await b.goto("/trips");
  await ready(b);
  await b.waitForTimeout(4000); // time for any late sync
  expect((await admin.from("trip_members").select("user_id").eq("trip_id", tripId)).data).toEqual([]);
  expect(await b.evaluate(() => JSON.parse(localStorage.getItem("trips") ?? "[]").length)).toBe(0);
  expect((await admin.from("trips").select("id").eq("id", tripId)).data, "the owner keeps the trip").toHaveLength(1);
});
