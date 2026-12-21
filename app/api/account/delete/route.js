import { apiError, missingEnv, rateLimit } from "@/lib/api";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { getCurrentUser } from "@/lib/supabase/server";

// POST { confirm: "delete my account" } → { ok: true }
// Deletes the signed-in person's account and everything in it: profile,
// trips (and the people invited to them lose access), posts, comments,
// likes, reviews, follows, share links, notifications and settings. Can't
// be undone. Call deleteAccount() in lib/account.js, which also clears this
// browser and signs out.
export async function POST(request) {
  const limited = await rateLimit(request, "account-delete", { limit: 5, windowSec: 3600 });
  if (limited) return limited;
  const noKey = missingEnv("NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_SECRET_KEY");
  if (noKey) return noKey;

  // Only from our own pages.
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) return apiError("Not allowed", 403);

  const user = await getCurrentUser();
  if (!user) return apiError("Sign in first", 401);

  let body;
  try {
    body = await request.json();
  } catch {
    return apiError("Invalid JSON");
  }
  if (body?.confirm !== "delete my account") return apiError("Confirm with { confirm: \"delete my account\" }");

  const { error } = await getSupabaseAdmin().auth.admin.deleteUser(user.id);
  if (error) {
    console.error("[account] delete failed:", error.message);
    return apiError("Couldn't delete your account. Try again.", 502);
  }
  return Response.json({ ok: true });
}
