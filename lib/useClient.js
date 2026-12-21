"use client";

import { useCallback, useState, useSyncExternalStore } from "react";

const subscribeNothing = () => () => {};

// false while rendering on the server and during hydration, true after.
// Use it to read browser-only things (localStorage, window) without a
// hydration mismatch and without setState in an effect.
export function useIsClient() {
  return useSyncExternalStore(subscribeNothing, () => true, () => false);
}

const changed = (a, b) => !a || a.length !== b.length || a.some((x, i) => !Object.is(x, b[i]));

// State that starts from read() in the browser and is read again whenever
// one of `deps` changes, like useState(read()) but hydration-safe. Returns
// [value, setValue]. Until the browser has hydrated, value is `fallback`.
export function useStored(read, deps, fallback) {
  const isClient = useIsClient();
  const [state, setState] = useState({ deps: null, value: fallback });
  const set = useCallback((v) => setState((s) => ({ ...s, value: typeof v === "function" ? v(s.value) : v })), []);
  const key = [isClient, ...deps];
  if (isClient && changed(state.deps, key)) {
    // Adjusting state while rendering when its inputs change (React's
    // recommended alternative to an effect for this).
    const value = read();
    setState({ deps: key, value });
    return [value, set];
  }
  return [state.value, set];
}

// The result of an async load for `key`, with no stale value from an
// earlier key: [value for this key or `empty`, setResult(key, value)].
export function useKeyed(key, empty = null) {
  const [state, setState] = useState({ key: undefined, value: empty });
  const setFor = useCallback((k, value) => setState({ key: k, value }), []);
  return [state.key === key ? state.value : empty, setFor];
}
