import { createHash } from "node:crypto";
import { rateLimit } from "@/lib/api";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { renderEmail } from "@/lib/notificationEmail";

// Sends notification emails that are due, one email per person, through
// Resend (https://resend.com). Off until RESEND_API_KEY is set.
//
//   POST  from the app after an action that notifies someone. Anyone may
//         call it (it only sends what's already due); rate limited.
//   GET   from the daily Vercel cron (vercel.json), with
//         Authorization: Bearer $CRON_SECRET. Catches anything missed, and
//         clears out old data (purge_old_data: year-old notifications,
//         90-day-old error reports, expired guest links).
//
// → { configured, sent, failed }

const RESEND = "https://api.resend.com/emails";

function configured() {
  return Boolean(process.env.RESEND_API_KEY && process.env.SUPABASE_SECRET_KEY && process.env.NEXT_PUBLIC_SUPABASE_URL);
}

async function send(to, { subject, text, html }, ids) {
  const res = await fetch(RESEND, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
      "Content-Type": "application/json",
      // Resend drops a repeat of the same batch, so a retry never doubles up.
      "Idempotency-Key": createHash("sha256").update(ids.sort().join(",")).digest("hex").slice(0, 64),
    },
    body: JSON.stringify({
      from: process.env.EMAIL_FROM || "ExploreTime <onboarding@resend.dev>",
      to: [to],
      subject,
      text,
      html,
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`Resend ${res.status}`);
}

export async function flush(siteUrl) {
  const db = getSupabaseAdmin();
  const { data, error } = await db.rpc("claim_notification_emails", { p_limit: 200 });
  if (error) throw error;
  const byUser = new Map();
  for (const row of data ?? []) {
    if (!byUser.has(row.user_id)) byUser.set(row.user_id, []);
    byUser.get(row.user_id).push(row);
  }
  let sent = 0;
  let failed = 0;
  for (const items of byUser.values()) {
    items.sort((a, b) => a.created_at.localeCompare(b.created_at));
    const ids = items.map((i) => i.id);
    try {
      await send(items[0].email, renderEmail(items, siteUrl), ids);
      sent += 1;
    } catch (err) {
      failed += 1;
      console.error("[notifications] email failed:", err?.message);
      await db.rpc("release_notification_emails", { p_ids: ids });
    }
  }
  return { sent, failed };
}

const siteUrlFor = (request) => process.env.NEXT_PUBLIC_SITE_URL || new URL(request.url).origin;

async function run(request) {
  if (!configured()) return Response.json({ configured: false, sent: 0, failed: 0 });
  try {
    return Response.json({ configured: true, ...(await flush(siteUrlFor(request))) });
  } catch (err) {
    console.error("[notifications] flush failed:", err?.message);
    return Response.json({ configured: true, error: "Couldn't send emails right now." }, { status: 502 });
  }
}

export async function POST(request) {
  const limited = await rateLimit(request, "notify-flush", { limit: 10, windowSec: 60, shared: true });
  if (limited) return limited;
  if (process.env.SUPABASE_SECRET_KEY && process.env.NEXT_PUBLIC_SUPABASE_URL) {
    const { error } = await getSupabaseAdmin().rpc("purge_old_data");
    if (error) console.error("[cron] clean-up failed:", error.message);
  }
  return run(request);
}

export async function GET(request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return Response.json({ error: "Not allowed." }, { status: 401 });
  }
  if (process.env.SUPABASE_SECRET_KEY && process.env.NEXT_PUBLIC_SUPABASE_URL) {
    const { error } = await getSupabaseAdmin().rpc("purge_old_data");
    if (error) console.error("[cron] clean-up failed:", error.message);
  }
  return run(request);
}
