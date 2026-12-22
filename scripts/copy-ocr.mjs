// Copies the receipt text reader's files (lib/receiptReader.js) from
// node_modules to public/ocr, so the browser loads them from our own site
// and not a third party. Runs after every npm install (package.json).
import { copyFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const tesseract = require.resolve("tesseract.js/package.json");
const core = dirname(createRequire(tesseract).resolve("tesseract.js-core/package.json"));
const english = dirname(require.resolve("@tesseract.js-data/eng/package.json"));
const out = join(dirname(fileURLToPath(import.meta.url)), "..", "public", "ocr");

mkdirSync(out, { recursive: true });
for (const from of [
  join(dirname(tesseract), "dist", "worker.min.js"),
  // One of these is downloaded, depending on what the device supports.
  join(core, "tesseract-core-lstm.wasm.js"),
  join(core, "tesseract-core-simd-lstm.wasm.js"),
  join(core, "tesseract-core-relaxedsimd-lstm.wasm.js"),
  join(english, "4.0.0_best_int", "eng.traineddata.gz"),
]) {
  copyFileSync(from, join(out, from.split(/[\\/]/).pop()));
}
