// Supabase client with the secret key, for API routes only. It bypasses
// row-level security, so it must never reach the browser: only import it
// from route handlers and other server-only code, and check every input
// first. Null when SUPABASE_SECRET_KEY isn't set.

import { createClient } from "@supabase/supabase-js";
import { SUPABASE_URL } from "@/lib/supabase/config";

let admin = null;

export function getSupabaseAdmin() {
  if (typeof window !== "undefined") throw new Error("getSupabaseAdmin() is server-only");
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!SUPABASE_URL || !key) return null;
  admin ??= createClient(SUPABASE_URL, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return admin;
}
