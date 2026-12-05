import { test } from "node:test";
import assert from "node:assert/strict";
import { makeConverter, balances, totalBy } from "@/lib/budget";

test("makeConverter converts both ways between local and home currency", () => {
  const convert = makeConverter("EUR", "USD", 1.1);
  assert.equal(convert(10, "EUR", "EUR"), 10);
  assert.ok(Math.abs(convert(10, "EUR", "USD") - 11) < 1e-9);
  assert.ok(Math.abs(convert(11, "USD", "EUR") - 10) < 1e-9);
  assert.equal(convert(10, "GBP", "USD"), null);
});

test("makeConverter returns null until the rate is known", () => {
  assert.equal(makeConverter("EUR", "USD", null)(10, "EUR", "USD"), null);
});

const people = [{ id: "you" }, { id: "jo" }];

test("balances split shared costs equally", () => {
  const b = balances([{ amount: 100, paidBy: "you", split: true }], people);
  assert.deepEqual(b, { you: 50, jo: -50 });
});

test("balances ignore costs that aren't shared, and evens out", () => {
  const b = balances(
    [
      { amount: 100, paidBy: "you", split: true },
      { amount: 100, paidBy: "jo", split: true },
      { amount: 999, paidBy: "jo", split: false },
    ],
    people,
  );
  assert.deepEqual(b, { you: 0, jo: 0 });
});

test("balances are all zero for a solo trip", () => {
  assert.deepEqual(balances([{ amount: 50, paidBy: "you", split: true }], [{ id: "you" }]), { you: 0 });
});

test("balances use the converted amount", () => {
  const b = balances([{ amount: 10, currency: "EUR", paidBy: "jo", split: true }], people, (e) => e.amount * 2);
  assert.deepEqual(b, { you: -10, jo: 10 });
});

test("totalBy adds up by a field", () => {
  assert.deepEqual(totalBy([{ amount: 5, category: "Food" }, { amount: 7, category: "Food" }, { amount: 1, category: "Stays" }], "category"), { Food: 12, Stays: 1 });
});
