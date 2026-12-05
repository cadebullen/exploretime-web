import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { memo, clearServerCache } from "@/lib/serverCache";

beforeEach(clearServerCache);

test("memo calls once and remembers the result", async () => {
  let calls = 0;
  const fn = async () => ++calls;
  assert.equal(await memo("k", 1000, fn), 1);
  assert.equal(await memo("k", 1000, fn), 1);
  assert.equal(calls, 1);
});

test("memo shares one call between requests made at the same time", async () => {
  let calls = 0;
  const fn = () => new Promise((r) => setTimeout(() => r(++calls), 20));
  const [a, b] = await Promise.all([memo("k", 1000, fn), memo("k", 1000, fn)]);
  assert.deepEqual([a, b, calls], [1, 1, 1]);
});

test("memo calls again after the time runs out", async () => {
  let calls = 0;
  await memo("k", 1, async () => ++calls);
  await new Promise((r) => setTimeout(r, 5));
  await memo("k", 1, async () => ++calls);
  assert.equal(calls, 2);
});

test("memo doesn't keep errors or empty (null) results", async () => {
  await assert.rejects(memo("e", 1000, async () => { throw new Error("down"); }));
  assert.equal(await memo("e", 1000, async () => "ok"), "ok");
  let calls = 0;
  await memo("n", 1000, async () => { calls++; return null; });
  await memo("n", 1000, async () => { calls++; return null; });
  assert.equal(calls, 2);
});
