// Runs in the browser before the app becomes interactive (Next.js
// instrumentation-client). Sends uncaught errors to error monitoring
// (lib/reportError.js → /api/report-error → app_errors table).
import { reportError } from "@/lib/reportError";

window.addEventListener("error", (e) => reportError(e.error ?? e.message, "error"));
window.addEventListener("unhandledrejection", (e) => reportError(e.reason, "unhandled rejection"));
