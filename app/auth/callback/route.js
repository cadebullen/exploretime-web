import { NextResponse } from "next/server";
import { getSupabaseServer } from "@/lib/supabase/server";
import { safeNext } from "@/lib/supabase/config";

// GET /auth/callback?code=…&next=/home
// Where Google/Apple/etc. and email magic links send people back. Swaps the
// one-time code for a session cookie, then continues to `next`.
export async function GET(request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const next = safeNext(searchParams.get("next"));
  const failed = (reason) =>
    NextResponse.redirect(`${origin}/login?error=${encodeURIComponent(reason)}`);

  // The provider can send the user back with an error (e.g. they cancelled).
  if (searchParams.get("error")) {
    return failed(searchParams.get("error_description") ?? "Sign-in was cancelled");
  }
  if (!code) return failed("Missing sign-in code");

  const supabase = await getSupabaseServer();
  if (!supabase) return failed("Sign-in isn't set up on this server");

  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) {
    console.error("[Auth callback]", error.message);
    return failed("That sign-in link has expired or was already used");
  }
  return NextResponse.redirect(`${origin}${next}`);
}
