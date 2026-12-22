"use client";

import { useEffect, useRef, useState } from "react";
import { readReceipt } from "@/lib/receiptReader";
import { btnOutline } from "@/lib/ui";

// "Add a receipt photo": reads the photo on this device and hands what it
// found to onRead, to put in a form for the person to check. onStart runs
// when a photo is picked. Never saves anything itself.
export default function ReceiptPhoto({ currencies, onStart, onRead }) {
  const [progress, setProgress] = useState(null); // null = not reading, else 0 to 1
  const [error, setError] = useState(null);
  const running = useRef(null); // AbortController for the photo being read
  const picker = useRef(null);

  // Leaving the page stops the reading.
  useEffect(() => () => running.current?.abort(), []);

  const read = async (file) => {
    const ctrl = new AbortController();
    running.current = ctrl;
    setError(null);
    setProgress(0);
    onStart();
    try {
      const found = await readReceipt(file, { currencies, onProgress: setProgress, signal: ctrl.signal });
      if (!ctrl.signal.aborted) onRead(found);
    } catch (err) {
      if (!ctrl.signal.aborted) setError(err.message);
    } finally {
      if (running.current === ctrl) {
        running.current = null;
        setProgress(null);
      }
    }
  };

  const cancel = () => {
    running.current?.abort();
    running.current = null;
    setProgress(null);
    // The Cancel button is about to go; keep keyboard focus here.
    requestAnimationFrame(() => picker.current?.focus());
  };

  return (
    <div className="space-y-2">
      {progress === null ? (
        <label className={`${btnOutline} w-full cursor-pointer focus-within:outline focus-within:outline-[3px] focus-within:outline-offset-2 focus-within:outline-marigold`}>
          Add a receipt photo
          <input
            ref={picker}
            type="file"
            accept="image/*"
            className="sr-only"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = ""; // so the same photo can be picked again
              if (file) read(file);
            }}
          />
        </label>
      ) : (
        <div className="flex items-center gap-3">
          <div className="min-w-0 flex-1">
            <p role="status" className="text-sm font-semibold">Reading the receipt…</p>
            <progress aria-label="Reading the receipt" max="1" value={progress || undefined} className="mt-1 block h-2 w-full accent-[var(--lagoon)]" />
          </div>
          <button type="button" onClick={cancel} className="min-h-11 px-2 font-semibold text-link underline">
            Cancel
          </button>
        </div>
      )}
      <p className="text-sm text-ink-muted">The photo stays on your device.</p>
      {error && <p role="alert" className="text-sm font-semibold text-danger">{error}</p>}
    </div>
  );
}
