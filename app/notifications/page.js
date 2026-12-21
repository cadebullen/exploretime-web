"use client";

import { useStored } from "@/lib/useClient";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import PageShell from "@/components/PageShell";
import Avatar from "@/components/Avatar";
import { useAuth } from "@/components/AuthProvider";
import { NOTIFICATIONS_READ_EVENT } from "@/components/NotificationBell";
import { getTrips, getTripData, dayPath, tripPath } from "@/lib/storage";
import { daysUntil } from "@/lib/useTripPage";
import { allStops } from "@/lib/tripPlan";
import { btnOutline, card, h1 } from "@/lib/ui";
import { displayName, timeAgo } from "@/lib/social";
import { listNotifications, markRead, watchNotifications, notificationHref } from "@/lib/notifications";
import { localTripIdFor, ROLE_LABELS } from "@/lib/tripSharing";
import { loadPrefs } from "@/lib/notifyPrefs";

const READ_KEY = "notificationsRead";
const PAGE = 30;

// Reminders worked out from your trips: trips coming up, places to book and
// trips to rate.
function buildReminders(on) {
  const items = [];
  for (const t of getTrips()) {
    const city = t.destination.split(",")[0];
    const until = daysUntil(t);
    const end = Math.round((new Date(t.endDate) - new Date()) / 86400000);
    if (on.tripSoon && until > 0 && until <= 30) {
      items.push({ id: `soon:${t.id}`, title: `${city} in ${until} day${until === 1 ? "" : "s"}`, body: "Check the plan and the checklist before you go.", href: tripPath(t, "checklist"), action: "Open checklist" });
    }
    const toBook = allStops(t).filter(({ stop }) => stop.reservable && !stop.booked);
    if (on.toBook && end >= 0 && toBook.length) {
      items.push({ id: `book:${t.id}:${toBook.length}`, title: `${toBook.length} place${toBook.length === 1 ? "" : "s"} to book in ${city}`, body: toBook.slice(0, 3).map((s) => s.stop.name).join(", "), href: dayPath(t, toBook[0].day.n), action: "See the plan" });
    }
    const ratings = getTripData(t, "ratings", null);
    if (on.rateTrip && end < 0 && end > -60 && !ratings?.overall) {
      items.push({ id: `rate:${t.id}`, title: `How was ${city}?`, body: "Rate the trip and the places you went.", href: tripPath(t, "rate"), action: "Rate trip" });
    }
  }
  return items;
}

// One account notification as a sentence and an optional quote.
function describe(n) {
  const trip = n.data?.trip ? n.data.trip.split(",")[0] : "your trip";
  switch (n.kind) {
    case "suggestion":
      return [`suggested a change to ${trip}`, n.data?.message];
    case "suggestion_decided":
      return [`${n.data?.accepted ? "accepted" : "declined"} your suggestion for ${trip}`, null];
    case "member_joined":
      return [`joined ${trip}${n.data?.role ? ` (${ROLE_LABELS[n.data.role]?.toLowerCase() ?? n.data.role})` : ""}`, null];
    case "follow":
      return ["started following you", null];
    case "like":
      return ["liked your post", null];
    case "comment":
      return ["commented on your post", n.data?.comment];
    default:
      return ["sent you a notification", null];
  }
}

function hrefFor(n) {
  if (n.trip_id) {
    const localId = localTripIdFor(n.trip_id);
    const trip = localId && getTrips().find((t) => t.id === localId);
    if (trip) return dayPath(trip, 1);
  }
  return notificationHref(n, localTripIdFor);
}

export default function NotificationsPage() {
  const { supabase, user } = useAuth();
  const [prefs, setPrefs] = useState(null);
  const [reminders, setReminders] = useState([]);
  const [readReminders, setReadReminders] = useStored(() => {
    try {
      return JSON.parse(localStorage.getItem(READ_KEY) ?? "[]");
    } catch {
      return [];
    }
  }, [], []);
  const [list, setList] = useState(null); // account notifications
  const [more, setMore] = useState(false);

  useEffect(() => {
    let alive = true;
    loadPrefs(supabase, user).then((p) => {
      if (!alive) return;
      setPrefs(p.page);
      setReminders(buildReminders(p.page));
    });
    return () => {
      alive = false;
    };
  }, [supabase, user]);

  const load = useCallback(() => {
    if (!supabase || !user) return Promise.resolve();
    return listNotifications(supabase, { limit: PAGE }).then(
      (rows) => {
        setList(rows);
        setMore(rows.length === PAGE);
      },
      () => setList([]),
    );
  }, [supabase, user]);

  useEffect(() => {
    if (!supabase || !user) return;
    load();
    return watchNotifications(supabase, user.id, load);
  }, [load, supabase, user]);

  const older = async () => {
    const rows = await listNotifications(supabase, { limit: PAGE, before: list[list.length - 1].created_at }).catch(() => []);
    setList((l) => [...l, ...rows]);
    setMore(rows.length === PAGE);
  };

  const shown = (list ?? []).filter((n) => prefs?.[n.kind] !== false);
  const unread = shown.filter((n) => !n.read_at).length + reminders.filter((r) => !readReminders.includes(r.id)).length;

  const markAll = async () => {
    const ids = reminders.map((r) => r.id);
    setReadReminders(ids);
    localStorage.setItem(READ_KEY, JSON.stringify(ids));
    if (supabase && user) {
      const now = new Date().toISOString();
      setList((l) => l?.map((n) => (n.read_at ? n : { ...n, read_at: now })) ?? l);
      await markRead(supabase, "all").catch(() => {});
      window.dispatchEvent(new Event(NOTIFICATIONS_READ_EVENT));
    }
  };

  const open = (n) => {
    if (n.read_at || !supabase) return;
    markRead(supabase, n.id)
      .then(() => window.dispatchEvent(new Event(NOTIFICATIONS_READ_EVENT)))
      .catch(() => {});
  };

  return (
    <PageShell width="max-w-[900px]">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className={h1}>Notifications</h1>
        <div className="flex flex-wrap items-center gap-3">
          {unread > 0 && (
            <button type="button" onClick={markAll} className={btnOutline}>
              Mark all as read
            </button>
          )}
          <Link href="/settings#notif" className="font-semibold text-link">
            Choose what shows here
          </Link>
        </div>
      </div>

      {user && (
        <section aria-labelledby="acct-h" className="mt-8">
          <h2 id="acct-h" className="text-xl font-bold">
            From other travelers
          </h2>
          {list === null ? (
            <p className="mt-2 text-ink-muted">Loading…</p>
          ) : shown.length ? (
            <>
              <ul className="mt-3 border-t border-line">
                {shown.map((n) => {
                  const [what, quote] = describe(n);
                  return (
                    <li key={n.id} className={`border-b border-line ${n.read_at ? "" : "bg-marigold-tint/40"}`}>
                      <Link href={hrefFor(n)} onClick={() => open(n)} className="flex items-start gap-3 px-2 py-3.5 text-ink no-underline hover:bg-paper">
                        <Avatar profile={n.actor} size={40} />
                        <span className="min-w-0 flex-1">
                          <span className="block">
                            <strong>{displayName(n.actor)}</strong> {what}
                          </span>
                          {quote && <span className="mt-0.5 block text-ink-muted">&ldquo;{quote}&rdquo;</span>}
                          <span className="block text-sm text-ink-muted">{timeAgo(n.created_at)}</span>
                        </span>
                        {!n.read_at && <span className="mt-2 h-2.5 w-2.5 shrink-0 rounded-full bg-marigold" aria-label="Unread" />}
                      </Link>
                    </li>
                  );
                })}
              </ul>
              {more && (
                <button type="button" onClick={older} className={`${btnOutline} mt-4`}>
                  Show older
                </button>
              )}
            </>
          ) : (
            <p className="mt-2 text-ink-muted">Nothing yet. Suggestions, people joining your trips, follows, likes and comments show up here.</p>
          )}
        </section>
      )}

      <section aria-labelledby="rem-h" className="mt-10">
        <h2 id="rem-h" className="text-xl font-bold">
          From your trips
        </h2>
        {reminders.length ? (
          <ul className="mt-3 space-y-3">
            {reminders.map((r) => {
              const isNew = !readReminders.includes(r.id);
              return (
                <li key={r.id} className={`${card} flex flex-wrap items-center justify-between gap-4 ${isNew ? "border-l-4 border-l-marigold" : ""}`}>
                  <div>
                    <p className="font-bold">{r.title}</p>
                    <p className="text-ink-muted">{r.body}</p>
                  </div>
                  <Link href={r.href} className="font-semibold text-link">
                    {r.action}
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="mt-2 text-ink-muted">You&apos;re all caught up.</p>
        )}
      </section>

      {!user && <p className="mt-8 text-sm text-ink-muted">Log in to see suggestions, follows, likes and comments from other travelers.</p>}
    </PageShell>
  );
}
