// Turns a person's due notifications into one email (subject, text, html).
// Pure: used by /api/notifications/flush and its tests.

const ROLE = { viewer: "can view", suggester: "can suggest", editor: "can edit" };
const SUGGESTION = {
  add_stop: "suggested adding a stop to",
  edit_stop: "suggested a change to a stop on",
  remove_stop: "suggested taking a stop off",
  comment: "left a comment on",
};

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

// One line about one notification: { line, quote? }
export function describe(n) {
  const who = n.actor_name?.trim() || "Someone";
  const trip = n.data?.trip || "your trip";
  switch (n.kind) {
    case "suggestion":
      return { line: `${who} ${SUGGESTION[n.data?.suggestion_kind] ?? "suggested a change to"} ${trip}`, quote: n.data?.message };
    case "suggestion_decided":
      return { line: `${who} ${n.data?.accepted ? "accepted" : "declined"} your suggestion on ${trip}` };
    case "member_joined":
      return { line: `${who} joined ${trip}${ROLE[n.data?.role] ? ` (${ROLE[n.data.role]})` : ""}` };
    case "comment":
      return { line: `${who} commented on your post`, quote: n.data?.comment };
    case "follow":
      return { line: `${who} started following you` };
    case "like":
      return { line: `${who} liked your post` };
    default:
      return { line: `${who} did something on ExploreTime` };
  }
}

// items: rows from claim_notification_emails for one person, oldest first.
export function renderEmail(items, siteUrl) {
  const base = String(siteUrl || "").replace(/\/+$/, "");
  const open = `${base}/notifications`;
  const settings = `${base}/settings#notif`;
  const lines = items.map(describe);
  const subject = lines.length === 1 ? lines[0].line : `${lines.length} updates on your ExploreTime trips`;
  const name = items[0]?.recipient_name?.trim();
  const hello = name ? `Hi ${name},` : "Hi,";

  const text = [
    hello,
    "",
    ...lines.flatMap((l) => [`• ${l.line}`, ...(l.quote ? [`  “${l.quote}”`] : [])]),
    "",
    `See them: ${open}`,
    "",
    `You get these because of your email settings. Change them: ${settings}`,
  ].join("\n");

  const html = `<!doctype html><html><body style="margin:0;background:#f6f4ef;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#1d1d1b">
<div style="max-width:560px;margin:0 auto;padding:32px 24px">
<p style="font-size:20px;font-weight:800;margin:0 0 24px">ExploreTime</p>
<p style="margin:0 0 16px">${esc(hello)}</p>
<ul style="padding-left:20px;margin:0 0 24px">${lines
    .map((l) => `<li style="margin:0 0 12px">${esc(l.line)}${l.quote ? `<br><span style="color:#5b5b57">“${esc(l.quote)}”</span>` : ""}</li>`)
    .join("")}</ul>
<p style="margin:0 0 32px"><a href="${esc(open)}" style="display:inline-block;background:#1d1d1b;color:#fff;text-decoration:none;padding:12px 20px;border-radius:999px;font-weight:600">Open ExploreTime</a></p>
<p style="font-size:13px;color:#5b5b57;margin:0">You get these because of your email settings. <a href="${esc(settings)}" style="color:#5b5b57">Change them</a>.</p>
</div></body></html>`;

  return { subject, text, html };
}
