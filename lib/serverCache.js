// Small in-memory cache for API routes on the server. Remembers results for
// `ttl` milliseconds and shares one call between identical requests made at
// the same time. null results aren't kept. Cleared when the server restarts.

const store = new Map(); // key -> { at, value } | { promise }
const MAX_ENTRIES = 2000;

export async function memo(key, ttl, fn) {
  const hit = store.get(key);
  if (hit?.promise) return hit.promise;
  if (hit && Date.now() - hit.at < ttl) return hit.value;

  const promise = (async () => fn())();
  store.set(key, { promise });
  try {
    const value = await promise;
    if (value === null || value === undefined) {
      // Nothing found (or the lookup failed quietly): try again next time.
      store.delete(key);
      return value;
    }
    if (store.size >= MAX_ENTRIES) store.delete(store.keys().next().value);
    store.set(key, { at: Date.now(), value });
    return value;
  } catch (err) {
    store.delete(key);
    throw err;
  }
}

export function clearServerCache() {
  store.clear();
}
