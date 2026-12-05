import { test } from "node:test";
import assert from "node:assert/strict";
import { countryFor, currencyName, CURRENCY_CODES } from "@/lib/countries";

test("countryFor matches the country at the end of the destination", () => {
  const pt = countryFor("Lisbon, Portugal");
  assert.equal(pt.name, "Portugal");
  assert.equal(pt.currency, "EUR");
  assert.equal(pt.emergency, "112");
  assert.equal(countryFor("Miami, FL, USA").currency, "USD");
});

test("countryFor ignores case and keeps the destination's own spelling", () => {
  assert.equal(countryFor("Madrid, ESPAÑA").name, "ESPAÑA");
});

test("countryFor returns null for unknown or empty destinations", () => {
  assert.equal(countryFor("Somewhere, Narnia"), null);
  assert.equal(countryFor(""), null);
  assert.equal(countryFor(undefined), null);
});

test("currencyName falls back to the code", () => {
  assert.equal(currencyName("EUR").toLowerCase(), "euro");
  assert.equal(currencyName("XYZ"), "XYZ");
  assert.ok(CURRENCY_CODES.includes("USD"));
});
