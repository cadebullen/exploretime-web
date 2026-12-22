import { admin, makeUser, sampleTrip } from "../fixtures/seed.mjs";
import { bell, dayOne, expect, ready, saved, test } from "./helpers.mjs";

test("post a trip; another traveler likes, comments, follows, rates and copies it", async ({ open }) => {
  const [ana, ben] = await Promise.all([makeUser("Ana"), makeUser("Ben")]);
  const a = await open(ana, sampleTrip());
  const tripId = await saved(a, ana);
  const body = `Go early to the castle ${ana.username}`;
  await a.goto("/community");
  await a.getByRole("button", { name: "Post", exact: true }).click();
  await a.getByLabel(/Attach one of your trips/).selectOption({ label: "Lisbon" });
  await expect(a.getByText("Posting makes this trip's plan visible to everyone.")).toBeVisible();
  await a.getByLabel("What would you tell a friend going there?").fill(body);
  await a.locator("#composer").getByRole("button", { name: "Post", exact: true }).click();
  await expect(a.getByRole("article").filter({ hasText: body })).toBeVisible();

  const b = await open(ben);
  const bodies = [];
  b.on("response", async (r) => /54421\/rest/.test(r.url()) && bodies.push(await r.text().catch(() => "")));
  await b.goto("/community");
  const post = b.getByRole("article").filter({ hasText: body });
  await post.getByRole("button", { name: "Like", exact: true }).click();
  await expect(post.getByText("1 like", { exact: true })).toBeVisible();
  await post.getByRole("button", { name: "Comment", exact: true }).click();
  await post.getByLabel("Write a comment").fill("Great tip");
  await post.getByRole("button", { name: "Post", exact: true }).click();
  await expect(post.getByText("Great tip")).toBeVisible();
  await post.getByRole("link", { name: ana.name }).click();
  await b.getByRole("button", { name: "Follow", exact: true }).click();
  await expect(b.getByRole("button", { name: "Following" })).toBeVisible();

  await b.goto(`/community/trip/${tripId}`);
  await expect(b.getByText("Tram 28")).toBeVisible();
  await b.getByRole("group", { name: "Rate the whole plan" }).or(b.getByRole("radiogroup", { name: "Rate the whole plan" })).getByRole("button").or(b.getByRole("radio")).nth(3).click();
  await expect(b.getByText("Thanks. Your review is saved.")).toBeVisible();
  await b.getByRole("button", { name: "Copy this trip" }).click();
  await b.waitForURL(/\/day\/1/);
  await expect(b.getByRole("link", { name: /Day 1.*2 stops/ })).toBeVisible();
  expect(bodies.join() + (await b.evaluate(() => JSON.stringify({ ...localStorage })))).not.toContain("SECRET");

  await expect(bell(a, /^Notifications, 3 unread/).first()).toBeVisible();
  await a.goto("/notifications");
  for (const t of [/liked your post/, /commented on your post/, /started following you/]) await expect(a.getByText(t)).toBeVisible();
  await a.getByRole("button", { name: "Mark all as read" }).click();
  await expect(bell(a, /^Notifications$/).first()).toBeVisible();
  await a.goto("/community");
  await a.getByRole("article").filter({ hasText: body }).getByRole("button", { name: "Delete", exact: true }).first().click();
  await expect(a.getByRole("article").filter({ hasText: body })).toHaveCount(0);
});

test("private and followers-only trips stay hidden from strangers", async ({ open }) => {
  const [ana, ben] = await Promise.all([makeUser("Ana"), makeUser("Ben")]);
  const a = await open(ana, sampleTrip());
  const tripId = await saved(a, ana);
  const b = await open(ben);
  await b.goto(`/community/trip/${tripId}`);
  await expect(b.getByRole("heading", { name: "This trip isn't available" })).toBeVisible();
  await dayOne(a);
  await ready(a);
  await a.getByRole("button", { name: "Share", exact: true }).click();
  await a.getByRole("radio", { name: /follow/i }).check();
  await a.getByRole("button", { name: "Save", exact: true }).click();
  await expect(a.getByText(/People who follow you can find this trip/)).toBeVisible();
  await b.reload();
  await expect(b.getByRole("heading", { name: "This trip isn't available" })).toBeVisible();
  await b.goto(`/u/${ana.username}`);
  await b.getByRole("button", { name: "Follow", exact: true }).click();
  await expect(b.getByRole("button", { name: "Following" })).toBeVisible();
  await b.goto(`/community/trip/${tripId}`);
  await expect(b.getByText("Tram 28")).toBeVisible();
});

test("report someone's post", async ({ open }) => {
  const [ana, ben] = await Promise.all([makeUser("Ana"), makeUser("Ben")]);
  const body = `Spam ${ana.username}`;
  await admin.from("posts").insert({ author_id: ana.id, body, tags: ["trip"] });
  const b = await open(ben);
  await b.goto("/community");
  await b.getByRole("article").filter({ hasText: body }).getByRole("button", { name: "Report" }).click();
  const box = b.getByRole("dialog");
  await box.getByRole("radio").first().check();
  await box.getByRole("button", { name: "Send report" }).click();
  await expect(box.getByText("Thanks. We'll take a look.")).toBeVisible();
  expect((await admin.from("reports").select("*").eq("reporter_id", ben.id)).data?.length).toBe(1);
});

// Known bug, expected to fail until it's fixed (then remove test.fail).
test("QA-014: a copied trip keeps its style answers, so the plan shows straight away", async ({ open }) => {
  test.fail();
  const [ana, ben] = await Promise.all([makeUser("Ana"), makeUser("Ben")]);
  const a = await open(ana, sampleTrip());
  const tripId = await saved(a, ana);
  await admin.from("trips").update({ visibility: "public" }).eq("id", tripId);
  const b = await open(ben);
  await b.goto(`/community/trip/${tripId}`);
  await b.getByRole("button", { name: "Copy this trip" }).click();
  await b.waitForURL(/\/day\/1/);
  await expect(b.getByRole("region", { name: /^Day 1,/ })).toBeVisible({ timeout: 6000 });
});
