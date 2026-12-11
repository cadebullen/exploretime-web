// Supabase project settings. Both values are public (the publishable key is
// meant for browsers; row-level security protects the data).
export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
export const SUPABASE_PUBLISHABLE_KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

// False until .env.local has both values, so the app still runs (signed-out)
// on machines without Supabase set up.
export const supabaseConfigured = Boolean(SUPABASE_URL && SUPABASE_PUBLISHABLE_KEY);

// Only allow redirects back into this site after sign-in: "/trips" yes,
// "https://evil.com" or "//evil.com" no.
export function safeNext(next, fallback = "/trips") {
  if (typeof next !== "string" || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) {
    return fallback;
  }
  return next;
}
