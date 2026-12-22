// Reads a receipt photo in the browser: the photo never leaves the device,
// and there's no AI service or cost per photo. The text reader (Tesseract)
// is about 4.5 MB to download, so it loads only when someone picks a photo.
// Its files are in public/ocr (scripts/copy-ocr.mjs).
//
//   const r = await readReceipt(file, { currencies: ["EUR", "USD"], onProgress });
//
// → what parseReceipt() in lib/receipt.js returns. It's a suggestion: put it
// in the form for the person to correct, and never save it by itself.
// Throws an Error with a message for the person when the photo can't be read.
import { parseReceipt } from "@/lib/receipt";

const MAX_BYTES = 25_000_000;
const MAX_SIDE = 2200; // enough for small print; more is only slower
const MIN_SIDE = 1200; // small photos read better enlarged

async function loadImage(file) {
  if (!file || (file.type && !file.type.startsWith("image/"))) throw new Error("Pick a photo of the receipt.");
  if (file.size > MAX_BYTES) throw new Error("That photo is too big. Try one under 25 MB.");
  try {
    return await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new Error("This browser can't open that photo. Try a JPG or PNG.");
  }
}

// Sized for reading, and grey: colour only adds noise.
function prepare(image) {
  const long = Math.max(image.width, image.height);
  const scale = long > MAX_SIDE ? MAX_SIDE / long : long < MIN_SIDE ? MIN_SIDE / long : 1;
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(image.width * scale);
  canvas.height = Math.round(image.height * scale);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#fff"; // behind transparent images
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.filter = "grayscale(1)";
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close?.();
  return canvas;
}

// onProgress(0 to 1) while it reads. signal: an AbortSignal to cancel; the
// promise then rejects with an AbortError.
export async function readReceipt(file, { currencies = [], onProgress, signal } = {}) {
  const canvas = prepare(await loadImage(file));
  signal?.throwIfAborted();

  let worker = null;
  let onAbort;
  const aborted = new Promise((_, reject) => {
    onAbort = () => reject(signal.reason);
    signal?.addEventListener("abort", onAbort);
  });
  // The library only reports a failed download of its language file here;
  // createWorker() itself would wait forever.
  let onFail;
  const failed = new Promise((_, reject) => (onFail = (e) => reject(new Error(String(e)))));
  failed.catch(() => {});
  const read = (async () => {
    const { createWorker, PSM } = (await import("tesseract.js")).default;
    worker = await createWorker("eng", 1, {
      workerPath: "/ocr/worker.min.js",
      corePath: "/ocr",
      langPath: "/ocr",
      workerBlobURL: false,
      logger: (m) => m.status === "recognizing text" && !signal?.aborted && onProgress?.(m.progress),
      errorHandler: onFail,
    });
    if (signal?.aborted) return null;
    // Read the receipt as one block: the other layouts take the prices for a
    // separate column and lose which label they belong to.
    await worker.setParameters({
      tessedit_pageseg_mode: PSM.SINGLE_BLOCK,
      preserve_interword_spaces: "1",
      user_defined_dpi: "300",
    });
    return (await worker.recognize(canvas)).data.text;
  })();

  try {
    const text = await Promise.race([read, aborted, failed]);
    return parseReceipt(text, { currencies });
  } catch (err) {
    if (signal?.aborted) throw err;
    console.error("[receipt]", err);
    throw new Error("Couldn't read the photo. Check your connection and try again, or type the amount.");
  } finally {
    signal?.removeEventListener("abort", onAbort);
    // Also when cancelled while it was still starting.
    read.catch(() => {}).finally(() => worker?.terminate());
  }
}
