import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { cachedJson } from "@/lib/apiCache";

const realFetch = globalThis.fetch;
let calls;
beforeEach(() => {
  calls = 0;
  sessionStorage.clear();
});
afterEach(() => {
  globalThis.fetch = realFetch;
});
const respond = (body, status = 200) => {
  globalThis.fetch = async () => {
    calls++;
    return new Response(JSON.stringify(body), { status });
  };
};

test("cachedJson reuses an earlier answer", async () => {
  respond({ ok: 1 });
  assert.deepEqual(await cachedJson("/api/a"), { ok: 1 });
  assert.deepEqual(await cachedJson("/api/a"), { ok: 1 });
  assert.equal(calls, 1);
});

test("identical requests at the same time make one call", async () => {
  respond({ ok: 2 });
  await Promise.all([cachedJson("/api/b"), cachedJson("/api/b"), cachedJson("/api/b")]);
  assert.equal(calls, 1);
});

test("POST bodies are part of the key", async () => {
  respond({ ok: 3 });
  await cachedJson("/api/route", { method: "POST", body: { stops: [1] } });
  await cachedJson("/api/route", { method: "POST", body: { stops: [2] } });
  await cachedJson("/api/route", { method: "POST", body: { stops: [1] } });
  assert.equal(calls, 2);
});

test("errors are not cached", async () => {
  respond({ error: "nope" }, 502);
  assert.deepEqual(await cachedJson("/api/c"), { error: "nope" });
  respond({ ok: 4 });
  assert.deepEqual(await cachedJson("/api/c"), { ok: 4 });
});

test("answers survive in sessionStorage", async () => {
  respond({ ok: 5 });
  await cachedJson("/api/d");
  const keys = Array.from({ length: sessionStorage.length }, (_, i) => sessionStorage.key(i));
  assert.ok(keys.some((k) => k.includes("/api/d")));
});
