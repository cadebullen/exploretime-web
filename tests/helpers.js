import { vi } from "vitest";

let ipCounter = 0;

// A Request from a fresh IP, so rate limits don't leak between tests.
export function req(url, init = {}, ip = `10.0.0.${++ipCounter}`) {
  return new Request(`http://localhost${url}`, {
    ...init,
    headers: { "x-forwarded-for": ip, ...(init.headers ?? {}) },
  });
}

// Stubs global fetch with a handler (url, init) => JSON body or Response.
export function mockFetch(handler) {
  const fn = vi.fn(async (url, init) => {
    const out = await handler(String(url), init);
    return out instanceof Response ? out : Response.json(out);
  });
  vi.stubGlobal("fetch", fn);
  return fn;
}
