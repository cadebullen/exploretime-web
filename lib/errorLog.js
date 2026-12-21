// Server side of error monitoring: scrub, fingerprint and store an error in
// the app_errors table (supabase/migrations/…_app_errors.sql). Used by
// /api/report-error (browser errors) and instrumentation.js (server errors).
// Never throws: reporting an error must not cause another one.

import { createHash } from "node:crypto";
import { getSupabaseAdmin } from "@/lib/supabase/admin";

// Secrets that must never be stored: share/invite tokens, manage keys,
// emails, API keys, JWTs.
const SCRUB = [
  [/\b[0-9a-f]{32,64}\b/gi, "[id]"],
  [/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "[email]"],
  [/\bsb_(secret|publishable)_[A-Za-z0-9_-]+/g, "[key]"],
  [/\bAIza[0-9A-Za-z_-]{20,}/g, "[key]"],
  [/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, "[jwt]"],
  [/\b(Bearer|token=|key=|apikey=|api_key=)\s*[^\s&"']+/gi, "$1[redacted]"],
];

export function scrub(text, max) {
  if (typeof text !== "string" || !text) return null;
  let out = text;
  for (const [re, rep] of SCRUB) out = out.replace(re, rep);
  return out.slice(0, max);
}

// Path only, no query string or hash (they can hold anything).
export function scrubPath(path) {
  if (typeof path !== "string" || !path) return null;
  const p = path.replace(/^https?:\/\/[^/]+/i, "").split(/[?#]/)[0];
  return scrub(p, 300);
}

export function fingerprint(source, message, stack) {
  // Same error = same message and same first stack frame, ignoring line
  // numbers' columns so small rebuilds don't split it.
  const frame = (stack ?? "").split("\n").find((l) => /^\s*at /.test(l))?.replace(/:\d+:\d+\)?$/, "") ?? "";
  return createHash("sha1").update(`${source}|${message}|${frame}`).digest("hex");
}

// { source: "client" | "server", message, stack?, path?, context?, userAgent? }
export async function logError({ source, message, stack, path, context, userAgent }) {
  try {
    const msg = scrub(String(message ?? "Unknown error"), 1000) ?? "Unknown error";
    const st = scrub(stack, 4000);
    const row = {
      fingerprint: fingerprint(source, msg, st),
      source,
      message: msg,
      stack: st,
      path: scrubPath(path),
      context: context && typeof context === "object" ? JSON.parse(scrub(JSON.stringify(context), 3000) ?? "null") : null,
      user_agent: scrub(userAgent, 300),
    };
    const db = process.env.SUPABASE_SECRET_KEY ? getSupabaseAdmin() : null;
    if (!db) {
      console.error(`[app error] ${row.source} ${row.path ?? ""} ${row.message}`);
      return false;
    }
    const { error } = await db.rpc("record_app_error", { p: row });
    if (error) console.error("[app error] couldn't store:", error.message);
    return !error;
  } catch (err) {
    console.error("[app error] reporter failed:", err?.message);
    return false;
  }
}
