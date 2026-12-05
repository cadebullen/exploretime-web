import { test } from "node:test";
import assert from "node:assert/strict";
import { visitMinutes, formatDuration, buildTimeline } from "@/lib/timeline";
import { stop } from "./setup/helpers.mjs";

test("visitMinutes: chosen length first, then meals by time of day, then category", () => {
  assert.equal(visitMinutes({ durationMin: 45, category: "Culture" }), 45);
  assert.equal(visitMinutes({ category: "Food", timeBlock: "Morning" }), 60);
  assert.equal(visitMinutes({ category: "Food", timeBlock: "Evening" }), 90);
  assert.equal(visitMinutes({ category: "Shopping" }), 60);
  assert.equal(visitMinutes({ category: "Something else" }), 90);
});

test("formatDuration", () => {
  assert.equal(formatDuration(45), "45 min");
  assert.equal(formatDuration(60), "1 h");
  assert.equal(formatDuration(150), "2 h 30 min");
});

test("buildTimeline adds visit and travel time in order", () => {
  const plan = [stop("a", "Morning", { durationMin: 60 }), stop("b", "Morning", { durationMin: 30 })];
  const t = buildTimeline(plan, (id) => (id === "b" ? 15 * 60 : 0), 9 * 60);
  assert.deepEqual([t.a.arrive, t.a.leave], [540, 600]);
  assert.deepEqual([t.b.arrive, t.b.leave], [615, 645]);
});

test("buildTimeline never starts a stop before its time of day", () => {
  const plan = [stop("a", "Morning", { durationMin: 30 }), stop("b", "Evening", { durationMin: 60 })];
  const t = buildTimeline(plan, () => 0, 9 * 60);
  assert.equal(t.b.arrive, 17 * 60);
});

test("buildTimeline keeps a set time and reports lateness", () => {
  const onTime = buildTimeline([stop("a", "Afternoon", { fixedTime: 14 * 60, durationMin: 60 })], () => 0, 9 * 60);
  assert.equal(onTime.a.arrive, 14 * 60);
  assert.equal(onTime.a.late, 0);
  const plan = [stop("a", "Morning", { durationMin: 240 }), stop("b", "Morning", { fixedTime: 11 * 60, durationMin: 30 })];
  const late = buildTimeline(plan, () => 0, 9 * 60);
  assert.equal(late.b.late, 120);
  assert.equal(late.b.arrive, 13 * 60);
});

test("buildTimeline waits for a place that opens a little later", () => {
  const t = buildTimeline([stop("a", "Morning", { durationMin: 60 })], () => 0, 8 * 60, () => 10 * 60);
  assert.equal(t.a.arrive, 10 * 60);
  assert.equal(t.a.waitedFor, 120);
});

test("buildTimeline flags visits that run past their time of day", () => {
  const t = buildTimeline([stop("a", "Morning", { durationMin: 240 })], () => 0, 10 * 60);
  assert.equal(t.a.overruns, true);
});
