import { randomBytes } from "node:crypto";
import { admin, emailLink, makeUser, sampleTrip } from "../fixtures/seed.mjs";
import { NEW, dayOne, expect, pickIdea, ready, saved, slowAccount, stops, test } from "./helpers.mjs";

test("sign up by email: link works once, the guest trip moves to the account, sign out clears the browser", async ({ open }) => {
  const email = `new-${randomBytes(4).toString("hex")}@example.test`;
  const page = await open(null, sampleTrip());
  await page.goto("/signup?next=/settings");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByRole("button", { name: "Email me a sign-in link" }).click();
  await expect(page.getByText("Check your email")).toBeVisible();
  const link = await emailLink(email);
  await page.goto(link);
  await expect(page).toHaveURL(/\/settings/);
  await expect(page.getByText(`Signed in as ${email}.`)).toBeVisible();
  const { data: users } = await admin.auth.admin.listUsers({ perPage: 1000 });
  const id = users.users.find((u) => u.email === email).id;
  const tripId = await saved(page, { id });
  expect(await stops(tripId)).toEqual(["São Jorge Castle", "Tram 28"]);

  await page.goto("/settings");
  await page.getByRole("button", { name: "Sign out" }).last().click();
  await expect.poll(() => page.evaluate(() => Object.keys(localStorage).filter((k) => /trip|day|sync:/i.test(k)))).toEqual([]);
  await page.goto(link);
  await expect(page).toHaveURL(/\/login\?error=|\/login/);
  await expect(page.getByRole("alert").filter({ hasText: /expired|already used|invalid/i })).toBeVisible();
});

test("the sign-in callback never sends people to another site", async ({ open }) => {
  const page = await open();
  for (const next of ["https://evil.example", "//evil.example", "/\\evil.example"]) {
    const res = await page.request.get(`/auth/callback?code=bad&next=${encodeURIComponent(next)}`, { maxRedirects: 0 });
    expect(new URL(res.headers().location).host).toBe("localhost:3211");
  }
});

test("a trip shows up, updates live and disappears on a second device", async ({ open }) => {
  const ana = await makeUser("Ana");
  const a = await open(ana, sampleTrip());
  const tripId = await saved(a, ana);
  const b = await open(ana);
  await b.goto("/trips");
  await expect(b.getByText("Lisbon").first()).toBeVisible();
  await dayOne(b);
  await expect(b.getByText("Tram 28").first()).toBeVisible();
  await dayOne(a);
  await pickIdea(a);
  await expect.poll(() => stops(tripId)).toContain(NEW);
  await expect(b.getByRole("region", { name: /^Day 1,/ }).getByText(NEW).first()).toBeVisible();
  // Private details follow the owner to the second device.
  expect(await b.evaluate(() => JSON.stringify({ ...localStorage }))).toContain("SECRET-NOTE");

  await a.goto("/settings");
  await ready(a);
  await a.getByRole("button", { name: "Delete all trips" }).click();
  await a.getByRole("button", { name: "Delete everything" }).click();
  await a.waitForURL(/\/trips\/new/);
  await expect.poll(async () => (await admin.from("trips").select("id").eq("owner_id", ana.id)).data.length).toBe(0);
  await b.goto("/trips");
  await expect.poll(() => b.evaluate(() => JSON.parse(localStorage.getItem("trips") ?? "[]").length)).toBe(0);
});

test("another person signing in on the same browser doesn't see or take the first person's trips", async ({ open }) => {
  const [ana, eve] = await Promise.all([makeUser("Ana"), makeUser("Eve")]);
  const page = await open(ana, sampleTrip());
  await saved(page, ana);
  await page.context().clearCookies(); // the session lapsed, no sign-out
  const { signIn } = await import("../fixtures/seed.mjs");
  await signIn(page.context(), eve);
  await page.goto("/trips");
  await expect.poll(() => page.evaluate(() => localStorage.getItem("sync:owner"))).toBe(eve.id);
  expect(await page.evaluate(() => JSON.stringify({ ...localStorage }))).not.toContain("SECRET");
  expect((await admin.from("trips").select("id").eq("owner_id", eve.id)).data).toEqual([]);
  expect((await admin.from("trips").select("id").eq("owner_id", ana.id)).data.length).toBe(1);
});

test("profile and settings save to the account and follow you to another device", async ({ open }) => {
  const [ana, ben] = await Promise.all([makeUser("Ana"), makeUser("Ben")]);
  const page = await open(ana);
  await page.goto("/settings");
  const form = page.locator("#account");
  await form.getByLabel("Username").fill(ben.username);
  await form.getByRole("button", { name: "Save profile" }).click();
  await expect(form.getByRole("alert")).toContainText(/taken|already/i);
  await form.getByLabel("Username").fill(ana.username);
  await form.getByLabel("Home city").fill("Porto");
  await form.getByRole("button", { name: "Save profile" }).click();
  await expect(form.getByText("Saved.", { exact: true })).toBeVisible();
  await page.locator("#notif").getByRole("checkbox", { name: /New followers/ }).first().uncheck();
  await page.getByRole("radio", { name: /everyone|public/i }).last().check();
  await expect.poll(async () => (await admin.from("user_settings").select("*").eq("user_id", ana.id)).data?.[0]?.default_visibility).toBe("public");

  const other = await open(ana);
  await other.goto("/settings");
  await expect(other.locator("#account").getByLabel("Home city")).toHaveValue("Porto");
  await expect(other.locator("#notif").getByRole("checkbox", { name: /New followers/ }).first()).not.toBeChecked();
  await expect(other.getByRole("radio", { name: /everyone|public/i }).last()).toBeChecked();
});

test("settings changed quickly one after another are all saved", async ({ open }) => {
  const ana = await makeUser("Ana");
  const page = await open(ana);
  await page.goto("/settings");
  await ready(page);
  const boxes = (p) => p.locator("#notif").getByRole("checkbox");
  const states = (p) => boxes(p).evaluateAll((all) => all.map((b) => b.checked));
  await expect(boxes(page).first()).toBeEnabled();
  const before = await states(page);
  expect(before.length).toBeGreaterThan(2);
  // Every switch, with no pause for saving in between.
  await boxes(page).evaluateAll((all) => all.forEach((b) => b.click()));
  await page.getByRole("radio", { name: /everyone|public/i }).last().check();
  const after = await states(page);
  expect(after).not.toEqual(before);
  await page.waitForTimeout(2500);
  const other = await open(ana);
  await other.goto("/settings");
  await ready(other);
  await expect.poll(() => states(other)).toEqual(after);
  await expect(other.getByRole("radio", { name: /everyone|public/i }).last()).toBeChecked();
});

test("deleting the account removes everything and signs out", async ({ open }) => {
  // The app allows 5 deletions an hour per address; earlier runs count too.
  const cleared = await admin.from("rate_limits").delete().like("key", "%account-delete%");
  expect(cleared.error).toBeNull();
  const ana = await makeUser("Ana");
  const page = await open(ana, sampleTrip());
  await saved(page, ana);
  await page.goto("/settings");
  await page.getByRole("button", { name: "Delete account" }).click();
  const go = page.getByRole("button", { name: "Delete my account" });
  await expect(go).toBeDisabled();
  await page.getByLabel("Type delete to confirm").fill("delete");
  await go.click();
  await expect.poll(() => new URL(page.url()).pathname).not.toBe("/settings");
  await page.goto("/privacy");
  for (const [table, col] of [["trips", "owner_id"], ["profiles", "id"], ["user_settings", "user_id"]]) {
    expect((await admin.from(table).select(col).eq(col, ana.id)).data, table).toEqual([]);
  }
  expect((await admin.auth.admin.getUserById(ana.id)).data.user).toBeNull();
  expect(await page.evaluate(() => localStorage.getItem("trips"))).toBeNull();
});

test("account deletion refuses other sites and signed-out visitors", async ({ open }) => {
  const ana = await makeUser("Ana");
  const page = await open(ana);
  const data = { confirm: "delete my account" };
  expect((await page.request.post("/api/account/delete", { data, headers: { origin: "https://evil.example" } })).status()).toBe(403);
  const guest = await open();
  expect((await guest.request.post("/api/account/delete", { data })).status()).toBe(401);
  expect((await admin.auth.admin.getUserById(ana.id)).data.user?.id).toBe(ana.id);
});

for (const what of ["Delete all trips", "Delete trip"]) {
  test(`QA-016: ${what}, clicked before the account library loads, still deletes from the account`, async ({ open }) => {
    const ana = await makeUser("Ana");
    const page = await open(ana, sampleTrip());
    const tripId = await saved(page, ana);
    await slowAccount(page);
    await page.goto(what === "Delete trip" ? "/trips" : "/settings");
    await page.getByRole("button", { name: what }).first().click();
    await page.getByRole("button", { name: what === "Delete trip" ? "Delete trip" : "Delete everything" }).click(); // confirm
    await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("trips") ?? "[]").length).catch(() => 1)).toBe(0);
    await ready(page);
    await page.goto("/trips");
    await ready(page);
    await page.waitForTimeout(6000); // time for any late deletion to go through
    const left = (await admin.from("trips").select("id").eq("id", tripId)).data.length;
    const back = await page.evaluate(() => JSON.parse(localStorage.getItem("trips") ?? "[]").length);
    expect({ left, back }, "in the account / back in the browser").toEqual({ left: 0, back: 0 });
  });
}
