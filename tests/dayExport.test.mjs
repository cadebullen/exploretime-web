import { test } from "node:test";
import assert from "node:assert/strict";
import { estimateSpend, buildIcs, googleMapsLinks } from "@/lib/dayExport";

test("estimateSpend adds up price levels and counts places without one", () => {
  assert.deepEqual(estimateSpend([{ priceLevel: 0 }, { priceLevel: 2 }, { priceLevel: null }, {}]), { low: 20, high: 40, priced: 2, unpriced: 2 });
  assert.deepEqual(estimateSpend([]), { low: 0, high: 0, priced: 0, unpriced: 0 });
});

test("buildIcs makes one event per timed stop, with escaping and CRLF lines", () => {
  const plan = [
    { id: "a", name: "Café, bar; and more", address: "1 Main St", website: "https://a.example" },
    { id: "b", name: "No time", address: "2 Main St" },
  ];
  const ics = buildIcs({ plan, times: { a: { arrive: 9 * 60, leave: 10 * 60 + 30 } }, date: new Date(2026, 11, 9), tripName: "Lisbon" });
  assert.equal((ics.match(/BEGIN:VEVENT/g) ?? []).length, 1);
  assert.match(ics, /DTSTART:20261209T090000\r\n/);
  assert.match(ics, /DTEND:20261209T103000\r\n/);
  assert.ok(ics.includes("SUMMARY:Café\\, bar\\; and more (Lisbon)"), "summary escapes commas and semicolons");
  assert.ok(ics.endsWith("END:VCALENDAR\r\n"));
  for (const line of ics.split("\r\n")) assert.ok(line.length <= 75, `line too long: ${line}`);
});

const pt = (id, lng) => ({ id, name: id, location: { lat: 1, lng } });

test("googleMapsLinks needs at least two located stops", () => {
  assert.deepEqual(googleMapsLinks([pt("a", 1)]), []);
  assert.deepEqual(googleMapsLinks([pt("a", 1), { id: "b" }]), []);
});

test("googleMapsLinks makes one link with waypoints for a normal day", () => {
  const links = googleMapsLinks([pt("a", 1), pt("b", 2), pt("c", 3)], ["WALK", "WALK"]);
  assert.equal(links.length, 1);
  assert.equal(links[0].mode, "walking");
  const url = new URL(links[0].url);
  assert.equal(url.searchParams.get("origin"), "1,1");
  assert.equal(url.searchParams.get("destination"), "1,3");
  assert.equal(url.searchParams.get("waypoints"), "1,2");
});

test("googleMapsLinks splits long days into parts that continue from each other", () => {
  const stops = Array.from({ length: 14 }, (_, i) => pt(`s${i}`, i));
  const links = googleMapsLinks(stops);
  assert.equal(links.length, 2);
  assert.match(links[0].label, /^Part 1: s0 → s10$/);
  assert.match(links[1].label, /^Part 2: s10 → s13$/);
});

test("googleMapsLinks uses driving when transit would need stops in between", () => {
  const links = googleMapsLinks([pt("a", 1), pt("b", 2), pt("c", 3)], ["TRANSIT", "TRANSIT"]);
  assert.equal(links[0].mode, "driving");
  assert.equal(googleMapsLinks([pt("a", 1), pt("b", 2)], ["TRANSIT"])[0].mode, "transit");
});
