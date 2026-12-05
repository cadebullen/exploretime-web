import { test } from "node:test";
import assert from "node:assert/strict";
import { orderPlan, movePlace, dropPlace, canMove, shortestOrder, isShortestOrder } from "@/lib/planOrder";
import { stop } from "./setup/helpers.mjs";

const ids = (list) => list.map((p) => p.id).join(",");
const plan = [stop("e1", "Evening"), stop("m1", "Morning"), stop("a1", "Afternoon"), stop("m2", "Morning")];

test("orderPlan sorts by time of day and keeps the user's order inside each", () => {
  assert.equal(ids(orderPlan(plan)), "m1,m2,a1,e1");
});

test("movePlace swaps within a time of day", () => {
  assert.equal(ids(movePlace(plan, "m2", -1)), "m2,m1,a1,e1");
});

test("movePlace crosses into the next or previous time of day at the edge", () => {
  const down = movePlace(plan, "m2", 1);
  assert.equal(ids(down), "m1,m2,a1,e1");
  assert.equal(down.find((p) => p.id === "m2").timeBlock, "Afternoon");
  const up = movePlace(plan, "a1", -1);
  assert.equal(up.find((p) => p.id === "a1").timeBlock, "Morning");
  assert.equal(ids(up), "m1,m2,a1,e1");
});

test("movePlace does nothing at the very start or end", () => {
  assert.equal(ids(movePlace(plan, "m1", -1)), "m1,m2,a1,e1");
  assert.equal(ids(movePlace(plan, "e1", 1)), "m1,m2,a1,e1");
});

test("canMove matches what movePlace can do", () => {
  assert.equal(canMove(plan, "m1", -1), false);
  assert.equal(canMove(plan, "m1", 1), true);
  assert.equal(canMove(plan, "e1", 1), false);
  assert.equal(canMove(plan, "missing", 1), false);
});

test("dropPlace before another stop takes that stop's time of day", () => {
  const out = dropPlace(plan, "e1", "Morning", "m1");
  assert.equal(ids(out), "e1,m1,m2,a1");
  assert.equal(out[0].timeBlock, "Morning");
});

test("dropPlace with no target goes to the end of the time of day", () => {
  assert.equal(ids(dropPlace(plan, "m1", "Afternoon", null)), "m2,a1,m1,e1");
});

test("dropPlace onto itself changes nothing", () => {
  assert.equal(ids(dropPlace(plan, "m1", "Morning", "m1")), "m1,m2,a1,e1");
});

test("shortestOrder visits places along a line in order, from the start", () => {
  const line = [
    stop("c", "Morning", { location: { lat: 0, lng: 0.3 } }),
    stop("a", "Morning", { location: { lat: 0, lng: 0.1 } }),
    stop("b", "Morning", { location: { lat: 0, lng: 0.2 } }),
    stop("x", "Morning"),
  ];
  const start = { location: { lat: 0, lng: 0 } };
  assert.equal(ids(shortestOrder(line, start)), "a,b,c,x");
  assert.equal(isShortestOrder(line, start), false);
  assert.equal(isShortestOrder(shortestOrder(line, start), start), true);
});

test("shortestOrder keeps places in their time of day", () => {
  const p = [
    stop("eve", "Evening", { location: { lat: 0, lng: 0.01 } }),
    stop("mor", "Morning", { location: { lat: 0, lng: 1 } }),
  ];
  assert.equal(ids(shortestOrder(p, { location: { lat: 0, lng: 0 } })), "mor,eve");
});
