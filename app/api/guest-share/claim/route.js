import { apiError, missingEnv, rateLimit } from "@/lib/api";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { getCurrentUser, getSupabaseServer } from "@/lib/supabase/server";
import { hashKey, isManageKey, isToken } from "@/lib/guestShare";

// POST { token, manageKey, tripId } → { ok: true }
// After a guest signs in and their trip is in the account (tripId), turns
// their guest link into a normal live link with the same address: from now
// on it shows the trip as it is, not the copy.
export async function POST(request) {
  const limited = await rateLimit(request, "guest-share-claim", { limit: 30, windowSec: 3600 });
  if (limited) return limited;
  const noKey = missingEnv("NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_SECRET_KEY");
  if (noKey) return noKey;

  const user = await getCurrentUser();
  if (!user) return apiError("Sign in first", 401);

  let body;
  try {
    body = await request.json();
  } catch {
    return apiError("Invalid JSON");
  }
  if (!isToken(body?.token) || !isManageKey(body?.manageKey) || typeof body?.tripId !== "string") {
    return apiError("Invalid link, key or trip");
  }

  // The trip must be the signed-in person's own (checked as them, with
  // row-level security).
  const supabase = await getSupabaseServer();
  const { data: trip } = await supabase
    .from("trips")
    .select("id")
    .eq("id", body.tripId)
    .eq("owner_id", user.id)
    .maybeSingle();
  if (!trip) return apiError("Trip not found", 404);

  const db = getSupabaseAdmin();
  const { data: claimed, error } = await db
    .from("guest_shares")
    .update({ claimed_at: new Date().toISOString() })
    .eq("token", body.token)
    .eq("manage_hash", hashKey(body.manageKey))
    .is("claimed_at", null)
    .is("revoked_at", null)
    .select("token");
  if (error) {
    console.error("[Guest share] claim", error.message);
    return apiError("Couldn't move the link", 502);
  }
  if (!claimed?.length) return apiError("That link no longer exists", 404);

  const { error: e2 } = await db
    .from("trip_share_links")
    .insert({ token: body.token, trip_id: trip.id, created_by: user.id });
  if (e2) {
    console.error("[Guest share] claim link", e2.message);
    // Put the guest link back so it keeps working.
    await db.from("guest_shares").update({ claimed_at: null }).eq("token", body.token);
    return apiError("Couldn't move the link", 502);
  }
  return Response.json({ ok: true });
}
