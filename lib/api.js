// Shared helpers for route handlers in app/api/.

// JSON error response in one shape: { error }.
export function apiError(message, status = 400, extra = {}) {
  return Response.json({ error: message, ...extra }, { status });
}

// Returns an error response when any of the named env vars is missing, else
// null. Keeps "key not set" from turning into a confusing upstream error.
export function missingEnv(...names) {
  const missing = names.filter((n) => !process.env[n]);
  if (missing.length === 0) return null;
  console.error("[API] missing env:", missing.join(", "));
  return apiError("Server is missing configuration", 500);
}

// --- Rate limiting ---------------------------------------------------------
// Fixed-window counter per client IP and bucket, kept in memory. Every route
// here proxies a paid API (Google Places/Routes, WeatherAPI, FXRates), so this
// stops one client from running up the bill.
//
// Limits are per server instance: on serverless hosting each instance counts
// separately, so treat this as a first line of defence. Swap the store for
// Supabase or Upstash Redis when a hard global limit is needed.

const hits = new Map(); // `${bucket}:${ip}` -> { count, resetAt }
const MAX_TRACKED = 10_000;

function clientIp(request) {
  const fwd = request.headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0].trim();
  return request.headers.get("x-real-ip") ?? "unknown";
}

// Returns a 429 response when the client is over `limit` requests per
// `windowSec` for this bucket, else null.
export function rateLimit(request, bucket, { limit = 60, windowSec = 60 } = {}) {
  const now = Date.now();
  const key = `${bucket}:${clientIp(request)}`;
  let entry = hits.get(key);

  if (!entry || entry.resetAt <= now) {
    if (hits.size >= MAX_TRACKED) {
      for (const [k, v] of hits) if (v.resetAt <= now) hits.delete(k);
      if (hits.size >= MAX_TRACKED) hits.clear();
    }
    entry = { count: 0, resetAt: now + windowSec * 1000 };
    hits.set(key, entry);
  }

  entry.count += 1;
  if (entry.count <= limit) return null;

  const retryAfter = Math.ceil((entry.resetAt - now) / 1000);
  return Response.json(
    { error: "Too many requests, try again shortly" },
    { status: 429, headers: { "Retry-After": String(retryAfter) } },
  );
}

// Test-only: clears the rate-limit counters.
export function _resetRateLimits() {
  hits.clear();
}

// --- Input checks ----------------------------------------------------------

export const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

// True for a real calendar date in YYYY-MM-DD form (rejects 2026-02-31).
export function isIsoDate(s) {
  if (!ISO_DATE.test(s ?? "")) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

// Whole number from a query param, clamped to [min, max]; `fallback` when
// missing or not a number.
export function intParam(value, { min, max, fallback }) {
  const n = parseInt(value ?? "", 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(Math.max(n, min), max);
}

// Google place ids are URL-safe base64-ish strings.
export function isPlaceId(s) {
  return typeof s === "string" && /^[A-Za-z0-9_-]{10,300}$/.test(s);
}

export const isLat = (n) => Number.isFinite(n) && n >= -90 && n <= 90;
export const isLng = (n) => Number.isFinite(n) && n >= -180 && n <= 180;
