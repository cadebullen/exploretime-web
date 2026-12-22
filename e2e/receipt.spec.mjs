// QA agent: "Add a receipt photo" on the Budget page, signed out. The receipts
// are drawn here, so no real person's receipt is in the repo.
import { test, expect, createTrip, finishTripStyle } from "./fixtures.mjs";
import AxeBuilder from "@axe-core/playwright";

const LUNCH = ["CAFE LISBOA", "Rua Augusta 12", "21/12/2026 13:05", "", "2 Coffee          4.00", "1 Sandwich        7.50", "1 Cake            3.80", "", "Subtotal         15.30", "IVA 13%           1.99", "TOTAL EUR        17.29"];

// Draws a receipt and returns it as a photo file. rough: taken by hand, so
// tilted, unevenly lit, a bit soft and grainy, on a dark table.
async function photo(page, lines, { rough = false } = {}) {
  const url = await page.evaluate(({ lines, rough }) => {
    const c = Object.assign(document.createElement("canvas"), { width: 1200, height: 1600 });
    const x = c.getContext("2d");
    x.fillStyle = rough ? "#4a3a2c" : "#fff";
    x.fillRect(0, 0, 1200, 1600);
    if (rough) { x.translate(600, 800); x.rotate(0.035); x.translate(-600, -800); x.filter = "blur(0.8px)"; }
    x.fillStyle = "#f6f3ea";
    x.fillRect(130, 120, 940, 1360);
    x.fillStyle = "#222";
    x.font = "bold 44px 'Courier New', monospace";
    lines.forEach((l, i) => x.fillText(l, 190, 230 + i * 84));
    if (rough) {
      x.setTransform(1, 0, 0, 1, 0, 0);
      x.filter = "none";
      const g = x.createLinearGradient(0, 0, 1200, 1600);
      g.addColorStop(0, "rgba(0,0,0,0)");
      g.addColorStop(1, "rgba(0,0,0,0.45)");
      x.fillStyle = g;
      x.fillRect(0, 0, 1200, 1600);
      const d = x.getImageData(0, 0, 1200, 1600);
      let seed = 7;
      for (let i = 0; i < d.data.length; i += 4) {
        seed = (seed * 16807) % 2147483647;
        const n = (seed / 2147483647 - 0.5) * 36;
        for (let k = 0; k < 3; k++) d.data[i + k] += n;
      }
      x.putImageData(d, 0, 0);
    }
    return c.toDataURL("image/jpeg", 0.85);
  }, { lines, rough });
  return { name: "receipt.jpg", mimeType: "image/jpeg", buffer: Buffer.from(url.split(",")[1], "base64") };
}

const form = (page) => page.locator("form").filter({ has: page.getByRole("heading", { name: "Add an expense" }) });
const picker = (page) => page.getByLabel("Add a receipt photo");
const amount = (page) => form(page).getByLabel("Amount");
const expenses = (page, n) => expect(page.getByRole("region", { name: "Totals" }).getByText(`${n} expense${n === 1 ? "" : "s"}`)).toBeVisible();

test.beforeEach(async ({ page }) => {
  await createTrip(page);
  await finishTripStyle(page);
  await page.goto(page.url().replace(/\/day\/1.*$/, "/budget"));
  await expect(picker(page)).toBeAttached();
});

test("fills in the form, waits for Add, and the amount can be corrected", async ({ page }) => {
  const sent = [];
  page.on("request", (r) => r.method() !== "GET" && sent.push(`${r.method()} ${r.url()}`));
  await picker(page).setInputFiles(await photo(page, LUNCH));
  await expect(amount(page)).toHaveValue("17.29", { timeout: 40_000 });
  await expect(form(page).getByLabel("Currency")).toHaveValue("EUR");
  await expect(form(page).getByLabel("What for (optional)")).toHaveValue(/CAFE LISBOA/i);
  await expenses(page, 0);
  await expect(page.getByRole("group", { name: "Other numbers on the receipt" }).getByRole("button", { name: /15\.30/ })).toBeVisible();
  const axe = await new AxeBuilder({ page }).include("form").withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(axe.violations.map((v) => v.id)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), "sideways scrolling").toBeLessThanOrEqual(0);

  await amount(page).fill("18.00");
  await page.getByRole("button", { name: "Add expense" }).click();
  await expenses(page, 1);
  await expect(page.getByRole("listitem").filter({ hasText: "CAFE LISBOA" })).toContainText("€18");
  await expect(amount(page)).toHaveValue("");
  await expect(page.getByRole("group", { name: "Other numbers on the receipt" })).toHaveCount(0);
  expect(sent, "the photo stays on the device").toEqual([]);
});

test("a tilted, grainy, badly lit photo still finds the total", async ({ page }) => {
  await picker(page).setInputFiles(await photo(page, LUNCH, { rough: true }));
  await expect(amount(page)).toHaveValue("17.29", { timeout: 40_000 });
});

test("Cancel stops the reading and changes nothing", async ({ page }) => {
  await page.route("**/ocr/**", async (r) => { await new Promise((d) => setTimeout(d, 1500)); await r.continue().catch(() => {}); });
  await picker(page).setInputFiles(await photo(page, LUNCH));
  await expect(page.getByText("Reading the receipt…")).toBeVisible();
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(picker(page)).toBeFocused();
  await page.waitForTimeout(6000); // longer than the reading takes
  await expect(amount(page)).toHaveValue("");
  await expect(form(page).getByRole("alert")).toHaveCount(0);
  expect(page.consoleErrors).toEqual([]);
});

test("an amount typed while the photo is being read is kept", async ({ page }) => {
  await picker(page).setInputFiles(await photo(page, LUNCH));
  await amount(page).fill("5");
  await expect(form(page).getByLabel("What for (optional)")).toHaveValue(/CAFE LISBOA/i, { timeout: 40_000 });
  await expect(amount(page)).toHaveValue("5");
});

test("a photo with no receipt, and files that aren't photos, say so", async ({ page }) => {
  await picker(page).setInputFiles(await photo(page, []));
  await expect(form(page).getByText("Couldn't find a total. Type the amount.")).toBeVisible({ timeout: 40_000 });
  await expect(amount(page)).toHaveValue("");
  await picker(page).setInputFiles({ name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("hello") });
  await expect(form(page).getByRole("alert")).toHaveText("Pick a photo of the receipt.");
  await picker(page).setInputFiles({ name: "broken.jpg", mimeType: "image/jpeg", buffer: Buffer.from("not a jpg") });
  await expect(form(page).getByRole("alert")).toContainText("can't open that photo");
});

test("offline says to check the connection", async ({ page, context }) => {
  const file = await photo(page, LUNCH);
  await context.setOffline(true);
  await picker(page).setInputFiles(file);
  await expect(form(page).getByRole("alert")).toContainText("Check your connection", { timeout: 20_000 });
  await expect(picker(page)).toBeEnabled();
});

// Known bugs, expected to fail until they're fixed (then remove test.fail).
test("QA-018: after failing offline, reading works again once back online", async ({ page, context }) => {
  test.fail();
  const file = await photo(page, LUNCH);
  await context.setOffline(true);
  await picker(page).setInputFiles(file);
  await expect(form(page).getByRole("alert")).toContainText("Check your connection", { timeout: 20_000 });
  await context.setOffline(false);
  await page.waitForTimeout(1000);
  await picker(page).setInputFiles(file);
  await expect(amount(page)).toHaveValue("17.29");
  await expect(form(page).getByRole("alert")).toHaveCount(0);
});

test("a receipt in a currency the trip doesn't use says so", async ({ page }) => {
  await picker(page).setInputFiles(await photo(page, ["THE CROWN PUB", "", "2 Ale            11.00", "1 Pie            13.50", "", "TOTAL GBP        24.50"]));
  await expect(form(page).getByText(/looks like it's in GBP/)).toBeVisible({ timeout: 40_000 });
  await expect(form(page).getByLabel("Currency")).not.toHaveValue("GBP");
});

test("QA-017: an amount typed with a decimal comma keeps its cents", async ({ page }) => {
  test.fail();
  await amount(page).pressSequentially("12,50");
  await page.getByRole("button", { name: "Add expense" }).click();
  await expect(page.getByRole("listitem").filter({ hasText: "Food and drink" }).filter({ hasText: "Delete" })).toContainText("12.50");
});
