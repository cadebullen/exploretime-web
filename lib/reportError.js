// Browser side of error monitoring: sends an error to /api/report-error.
// At most 20 per page load, each distinct message once. Never throws.

const sent = new Set();
let count = 0;

export function reportError(error, kind = "error") {
  try {
    if (typeof window === "undefined") return;
    const message = String(error?.message ?? error ?? "Unknown error").slice(0, 1000);
    // Noise from browser extensions and cancelled requests.
    if (/ResizeObserver loop|Script error\.?$|AbortError|chrome-extension:|moz-extension:/.test(message)) return;
    if (sent.has(message) || count >= 20) return;
    sent.add(message);
    count += 1;
    const body = JSON.stringify({
      message,
      stack: typeof error?.stack === "string" ? error.stack.slice(0, 4000) : null,
      path: window.location.pathname,
      kind,
    });
    const blob = new Blob([body], { type: "application/json" });
    if (!navigator.sendBeacon?.("/api/report-error", blob)) {
      fetch("/api/report-error", { method: "POST", body, headers: { "Content-Type": "application/json" }, keepalive: true }).catch(() => {});
    }
  } catch {
    // Reporting must never break the page.
  }
}
