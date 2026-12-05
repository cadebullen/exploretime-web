import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizeProfile, DEFAULT_PROFILE, INTEREST_OPTIONS, VIBE_OPTIONS, BUDGET_OPTIONS, SOCIAL_OPTIONS, STEP_TITLES, TOTAL_STEPS } from "@/lib/tripStyle";

test("there is a title for every step and options for each question", () => {
  assert.equal(STEP_TITLES.length, TOTAL_STEPS);
  for (const list of [VIBE_OPTIONS, BUDGET_OPTIONS, SOCIAL_OPTIONS, INTEREST_OPTIONS]) assert.ok(list.length > 2);
});

test("option values are unique", () => {
  for (const list of [VIBE_OPTIONS, BUDGET_OPTIONS, SOCIAL_OPTIONS]) {
    assert.equal(new Set(list.map((o) => o.value)).size, list.length);
  }
  assert.equal(new Set(INTEREST_OPTIONS.map((o) => o.id)).size, INTEREST_OPTIONS.length);
});

test("normalizeProfile fills defaults for an empty profile", () => {
  assert.deepEqual(normalizeProfile({}), normalizeProfile(DEFAULT_PROFILE));
  assert.deepEqual(normalizeProfile(null).interests, ["museums", "cafes"]);
});

test("normalizeProfile maps answers saved by older versions", () => {
  const p = normalizeProfile({ vibe: "adventurous", budget: "budget", social: "social", interests: ["food", "Culture", "museums"] });
  assert.equal(p.vibe, "raw-nature");
  assert.equal(p.budget, "low");
  assert.equal(p.social, "high");
  assert.deepEqual(p.interests, ["cafes", "museums"]);
});

test("normalizeProfile keeps current answers as they are", () => {
  const p = { vibe: "coastal-sunny", budget: "hybrid", social: "low", interests: ["beaches", "diving"] };
  assert.deepEqual(normalizeProfile(p), p);
});
