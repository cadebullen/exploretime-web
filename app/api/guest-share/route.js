import { apiError, missingEnv, rateLimit } from "@/lib/api";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { cleanPlan, hashKey, isManageKey, isToken, newManageKey, newToken } from "@/lib/guestShare";

// View-only links for people who aren't signed in (lib/shareLinks.js calls
// these). The browser keeps the manage key; only its hash is stored.
//
// POST   { plan }                     → { token, manageKey, expiresAt }   new link
// POST   { plan, token, manageKey }   → { token, expiresAt }              refresh it
// DELETE { token, manageKey }         → { ok: true }                      turn it off

const DAYS_90 = 90 * 86400_000;

async function readBody(request) {
  try {
    const text = await request.text();
    if (text.length > 400_000) return { error: apiError("Too large", 413) };
    return { body: JSON.parse(text) };
  } catch {
    return { error: apiError("Invalid JSON") };
  }
}

export async function POST(request) {
  const limited = await rateLimit(request, "guest-share", { limit: 20, windowSec: 3600, shared: true });
  if (limited) return limited;
  const noKey = missingEnv("NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_SECRET_KEY");
  if (noKey) return noKey;

  const { body, error } = await readBody(request);
  if (error) return error;

  let plan;
  try {
    plan = cleanPlan(body?.plan);
  } catch (err) {
    return apiError(err.message);
  }

  const db = getSupabaseAdmin();
  const expiresAt = new Date(Date.now() + DAYS_90).toISOString();

  // Refresh an existing link.
  if (body.token !== undefined || body.manageKey !== undefined) {
    if (!isToken(body.token) || !isManageKey(body.manageKey)) return apiError("Invalid link or key");
    const { data, error: e } = await db
      .from("guest_shares")
      .update({ plan, updated_at: new Date().toISOString(), expires_at: expiresAt })
      .eq("token", body.token)
      .eq("manage_hash", hashKey(body.manageKey))
      .is("revoked_at", null)
      .is("claimed_at", null)
      .select("token");
    if (e) {
      console.error("[Guest share] refresh", e.message);
      return apiError("Couldn't update the link", 502);
    }
    if (!data?.length) return apiError("That link no longer exists", 404);
    return Response.json({ token: body.token, expiresAt });
  }

  const token = newToken();
  const manageKey = newManageKey();
  const { error: e } = await db
    .from("guest_shares")
    .insert({ token, manage_hash: hashKey(manageKey), plan, expires_at: expiresAt });
  if (e) {
    console.error("[Guest share] create", e.message);
    return apiError("Couldn't create the link", 502);
  }
  return Response.json({ token, manageKey, expiresAt });
}

export async function DELETE(request) {
  const limited = await rateLimit(request, "guest-share-delete", { limit: 30, windowSec: 3600 });
  if (limited) return limited;
  const noKey = missingEnv("NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_SECRET_KEY");
  if (noKey) return noKey;

  const { body, error } = await readBody(request);
  if (error) return error;
  if (!isToken(body?.token) || !isManageKey(body?.manageKey)) return apiError("Invalid link or key");

  const { error: e } = await getSupabaseAdmin()
    .from("guest_shares")
    .update({ revoked_at: new Date().toISOString() })
    .eq("token", body.token)
    .eq("manage_hash", hashKey(body.manageKey));
  if (e) {
    console.error("[Guest share] turn off", e.message);
    return apiError("Couldn't turn the link off", 502);
  }
  return Response.json({ ok: true });
}
