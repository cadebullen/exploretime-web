import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { GET as currency } from "@/app/api/currency/route";

process.env.FXRATES_CURRENCY_CONVERTOR_API_KEY ??= "test-key";

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

test("currency API needs a 'to' currency", async () => {
  const res = await currency(new Request("http://x/api/currency?from=usd"));
  assert.equal(res.status, 400);
});

test("currency API returns the rate from the rates service", async () => {
  let asked;
  globalThis.fetch = async (url) => {
    asked = url;
    return new Response(JSON.stringify({ success: true, rates: { EUR: 0.92 } }));
  };
  const res = await currency(new Request("http://x/api/currency?from=usd&to=eur"));
  assert.deepEqual(await res.json(), { from: "USD", to: "EUR", rate: 0.92 });
  assert.match(asked, /base=USD&currencies=EUR/);
});

test("currency API reports a service error and a network failure", async () => {
  const quiet = console.error;
  console.error = () => {};
  try {
    globalThis.fetch = async () => new Response(JSON.stringify({ success: false }));
    assert.equal((await currency(new Request("http://x/api/currency?to=EUR"))).status, 502);
    globalThis.fetch = async () => {
      throw new Error("offline");
    };
    assert.equal((await currency(new Request("http://x/api/currency?to=EUR"))).status, 502);
  } finally {
    console.error = quiet;
  }
});
