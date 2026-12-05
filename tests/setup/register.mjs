// Loaded with `node --import` before the tests. Lets plain Node run the app's
// library code: resolves the "@/..." import alias, treats the project's .js
// files as ES modules, swaps React and Next for small stubs (the tests only
// call plain functions, never hooks), and gives the tests a localStorage.
import { register } from "node:module";

register("./loader.mjs", import.meta.url);

class MemoryStorage {
  #data = new Map();
  get length() {
    return this.#data.size;
  }
  key(i) {
    return [...this.#data.keys()][i] ?? null;
  }
  getItem(k) {
    return this.#data.has(k) ? this.#data.get(k) : null;
  }
  setItem(k, v) {
    this.#data.set(k, String(v));
  }
  removeItem(k) {
    this.#data.delete(k);
  }
  clear() {
    this.#data.clear();
  }
}

const storage = new MemoryStorage();
// Object.keys(localStorage) must list the saved keys, like a browser.
globalThis.localStorage = new Proxy(storage, {
  ownKeys: (t) => [...Array(t.length).keys()].map((i) => t.key(i)),
  getOwnPropertyDescriptor: (t, k) =>
    typeof k === "string" && t.getItem(k) !== null
      ? { enumerable: true, configurable: true, value: t.getItem(k) }
      : undefined,
  get: (t, k) => {
    const v = t[k];
    return typeof v === "function" ? v.bind(t) : v;
  },
});
globalThis.sessionStorage = new MemoryStorage();
globalThis.window = globalThis;
globalThis.dispatchEvent ??= () => true;
