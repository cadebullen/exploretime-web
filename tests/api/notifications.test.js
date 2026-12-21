import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { req, mockFetch } from "../helpers";
import { describe as line, renderEmail } from "@/lib/notificationEmail";

const row = (over = {}) => ({
  id: crypto.randomUUID(), user_id: "u1", email: "ana@x.com", recipient_name: "Ana", actor_name: "Ben",
  kind: "suggestion", data: { trip: "Lisbon", suggestion_kind: "add_stop", message: "Try the <tram>" },
  created_at: new Date().toISOString(), ...over,
});

describe("notification emails", () => {
  it("reads naturally for each kind", () => {
    expect(line(row()).line).toBe("Ben suggested adding a stop to Lisbon");
    expect(line(row({ kind: "suggestion_decided", data: { trip: "Lisbon", accepted: false } })).line).toBe("Ben declined your suggestion on Lisbon");
    expect(line(row({ kind: "member_joined", data: { trip: "Rome", role: "editor" } })).line).toBe("Ben joined Rome (can edit)");
    expect(line(row({ kind: "follow", actor_name: null })).line).toBe("Someone started following you");
  });
  it("one subject per email, escaped HTML, a settings link", () => {
    const one = renderEmail([row()], "https://exploretime.app/");
    expect(one.subject).toBe("Ben suggested adding a stop to Lisbon");
    expect(one.html).toContain("Try the &lt;tram&gt;");
    expect(one.html).not.toContain("<tram>");
    expect(one.text).toContain("https://exploretime.app/settings#notif");
    expect(renderEmail([row(), row({ kind: "like" })], "https://x").subject).toBe("2 updates on your ExploreTime trips");
  });
});

describe("/api/notifications/flush", () => {
  let rpc, claimed;
  beforeEach(() => {
    vi.resetModules();
    Object.assign(process.env, { RESEND_API_KEY: "re_test", SUPABASE_SECRET_KEY: "sb_secret_test", NEXT_PUBLIC_SUPABASE_URL: "https://x.supabase.co", CRON_SECRET: "cron" });
    claimed = [row(), row({ kind: "like" }), row({ user_id: "u2", email: "cy@x.com", recipient_name: "Cy" })];
    rpc = vi.fn(async (name) => (name === "claim_notification_emails" ? { data: claimed, error: null } : { data: null, error: null }));
    vi.doMock("@/lib/supabase/admin", () => ({ getSupabaseAdmin: () => ({ rpc }) }));
  });
  afterEach(() => {
    vi.doUnmock("@/lib/supabase/admin");
    vi.unstubAllGlobals();
    for (const k of ["RESEND_API_KEY", "CRON_SECRET"]) delete process.env[k];
  });
  const route = () => import("@/app/api/notifications/flush/route");

  it("sends one email per person through Resend", async () => {
    const fetch = mockFetch(() => ({ id: "email_1" }));
    const res = await (await route()).POST(req("/api/notifications/flush", { method: "POST" }));
    expect(await res.json()).toEqual({ configured: true, sent: 2, failed: 0 });
    expect(fetch).toHaveBeenCalledTimes(2);
    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe("https://api.resend.com/emails");
    expect(init.headers.Authorization).toBe("Bearer re_test");
    expect(JSON.parse(init.body)).toMatchObject({ to: ["ana@x.com"], subject: "2 updates on your ExploreTime trips" });
  });

  it("puts a failed email back to try again later", async () => {
    mockFetch((url, init) => (JSON.parse(init.body).to[0] === "cy@x.com" ? new Response("no", { status: 500 }) : { id: "ok" }));
    const res = await (await route()).POST(req("/api/notifications/flush", { method: "POST" }));
    expect(await res.json()).toMatchObject({ sent: 1, failed: 1 });
    expect(rpc).toHaveBeenCalledWith("release_notification_emails", { p_ids: [claimed[2].id] });
  });

  it("does nothing until Resend is set up", async () => {
    delete process.env.RESEND_API_KEY;
    const res = await (await route()).POST(req("/api/notifications/flush", { method: "POST" }));
    expect(await res.json()).toEqual({ configured: false, sent: 0, failed: 0 });
    expect(rpc).not.toHaveBeenCalledWith("claim_notification_emails", expect.anything());
  });

  it("the cron needs its secret", async () => {
    mockFetch(() => ({ id: "ok" }));
    const { GET } = await route();
    expect((await GET(req("/api/notifications/flush"))).status).toBe(401);
    expect((await GET(req("/api/notifications/flush", { headers: { authorization: "Bearer wrong" } }))).status).toBe(401);
    expect((await GET(req("/api/notifications/flush", { headers: { authorization: "Bearer cron" } }))).status).toBe(200);
  });
});
