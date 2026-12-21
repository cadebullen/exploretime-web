import { test, expect, createTrip, finishTripStyle, RECOMMENDATIONS } from "./fixtures.mjs";

test("signed out: share a view-only link of the plan (no private data uploaded)", async ({ page }) => {
  const uploads = [];
  page.guestShare = (request) => {
    uploads.push(JSON.parse(request.postData() ?? "{}"));
    return { token: "a".repeat(32), manageKey: "b".repeat(48), expiresAt: "2027-03-01T00:00:00Z" };
  };
  await createTrip(page);
  await finishTripStyle(page);
  const day = page.getByRole("region", { name: /^Day 1,/ });
  await day.getByRole("button", { name: "Plan my day for me" }).click();
  await expect(day.getByText(new RegExp(RECOMMENDATIONS.map((p) => p.name).join("|"))).first()).toBeVisible();

  await page.getByRole("button", { name: "Share", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: /Share Lisbon/ });
  await expect(dialog).toBeVisible();
  // Inviting people needs an account.
  await expect(dialog.getByRole("link", { name: "Log in" })).toBeVisible();

  await dialog.getByRole("button", { name: "Make a link" }).click();
  await expect(dialog.getByText(new RegExp(`/t/${"a".repeat(32)}`)).or(dialog.locator(`input[value*="/t/${"a".repeat(32)}"]`)).first()).toBeVisible();

  expect(uploads).toHaveLength(1);
  const plan = uploads[0].plan;
  expect(plan.trip.destination).toBe("Lisbon, Portugal");
  expect(plan.items.length).toBeGreaterThan(0);
  // Only the plan: trip basics, days and stops. No trip data (budget
  // expenses, checklist…), and no key on a first share.
  expect(Object.keys(uploads[0])).toEqual(["plan"]);
  expect(Object.keys(plan).sort()).toEqual(["days", "items", "trip"]);
  expect(Object.keys(plan.trip).sort()).toEqual(["activity_profile", "destination", "end_date", "place_id", "start_date", "title"]);
  expect(JSON.stringify(plan)).not.toMatch(/expenses|checklist|"note"/);
  expect(page.consoleErrors).toEqual([]);
});
