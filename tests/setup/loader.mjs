// Module hooks for the tests (see register.mjs).
import { pathToFileURL, fileURLToPath } from "node:url";
import path from "node:path";

const ROOT = path.resolve(fileURLToPath(import.meta.url), "../../..");
const STUBS = {
  react: "react.mjs",
  "next/navigation": "next-navigation.mjs",
};

export async function resolve(specifier, context, next) {
  if (STUBS[specifier]) {
    return { url: pathToFileURL(path.join(ROOT, "tests/setup/stubs", STUBS[specifier])).href, shortCircuit: true };
  }
  if (specifier.startsWith("@/")) {
    const file = path.join(ROOT, specifier.slice(2));
    return { url: pathToFileURL(file.endsWith(".js") ? file : `${file}.js`).href, shortCircuit: true };
  }
  return next(specifier, context);
}

export async function load(url, context, next) {
  if (url.startsWith("file:") && url.endsWith(".js") && !url.includes("node_modules")) {
    return { ...(await next(url, { ...context, format: "module" })), format: "module" };
  }
  return next(url, context);
}
