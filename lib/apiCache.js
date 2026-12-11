"use client";

// Fetches JSON from the app's own API with a cache in this browser tab, so
// going back to a page or switching days doesn't wait on the same request
// again. Identical requests made at the same time share one network call.
//
//   cachedJson(url, { ttl, method, body })  → parsed JSON (errors included)
//
// Results are kept in memory and in sessionStorage (survives a reload,
// cleared when the tab closes). Responses with an "error" field and failed
// requests are never cached.

const memory = new Map(); // key -> { at, data }
const inFlight = new Map(); // key -> Promise
const PREFIX = "api:";
const MINUTE = 60 * 1000;

function readStored(key, ttl) {
  try {
    const raw = sessionStorage.getItem(PREFIX + key);
    if (!raw) return null;
    const hit = JSON.parse(raw);
    return Date.now() - hit.at < ttl ? hit : null;
  } catch {
    return null;
  }
}

function store(key, data) {
  const hit = { at: Date.now(), data };
  memory.set(key, hit);
  try {
    sessionStorage.setItem(PREFIX + key, JSON.stringify(hit));
  } catch {
    // Storage full: drop our older entries and carry on with memory only.
    try {
      Object.keys(sessionStorage)
        .filter((k) => k.startsWith(PREFIX))
        .forEach((k) => sessionStorage.removeItem(k));
    } catch {}
  }
}

// Reads an API response as JSON. A 429 (too many requests) becomes a plain
// message with how long to wait, so pages can show it instead of nothing.
export async function readApi(res) {
  let data;
  try {
    data = await res.json();
  } catch {
    data = {};
  }
  if (res.status === 429) {
    const wait = Number(res.headers.get("Retry-After")) || 30;
    return {
      ...data,
      error: `Too many requests right now. Try again in ${wait < 60 ? `${wait} seconds` : `about ${Math.ceil(wait / 60)} minutes`}.`,
      rateLimited: true,
      retryAfter: wait,
    };
  }
  if (!res.ok && !data?.error) return { ...data, error: "Something went wrong. Try again in a moment." };
  return data;
}

export async function cachedJson(url, { ttl = 30 * MINUTE, method = "GET", body } = {}) {
  const key = `${method} ${url} ${body ? JSON.stringify(body) : ""}`;
  const mem = memory.get(key);
  if (mem && Date.now() - mem.at < ttl) return mem.data;
  const stored = readStored(key, ttl);
  if (stored) {
    memory.set(key, stored);
    return stored.data;
  }
  if (inFlight.has(key)) return inFlight.get(key);

  const p = fetch(url, body ? { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : { method })
    .then(async (r) => {
      const data = await readApi(r);
      if (r.ok && !data?.error) store(key, data);
      return data;
    })
    .finally(() => inFlight.delete(key));
  inFlight.set(key, p);
  return p;
}

export const TTL = { short: 10 * MINUTE, medium: 30 * MINUTE, long: 6 * 60 * MINUTE, day: 24 * 60 * MINUTE };
