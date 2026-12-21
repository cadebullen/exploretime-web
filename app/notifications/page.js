"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import PageShell from "@/components/PageShell";
import { getTrips, getTripData, dayPath, tripPath } from "@/lib/storage";
import { daysUntil } from "@/lib/useTripPage";
import { allStops } from "@/lib/tripPlan";
import { btnOutline, card, h1 } from "@/lib/ui";
import Avatar from "@/components/Avatar";
import { useAuth } from "@/components/AuthProvider";
import { activityFor, displayName, timeAgo } from "@/lib/social";
import { getNotifyPrefs } from "@/lib/notifyPrefs";

const READ_KEY = "notificationsRead";

// Reminders worked out from your trips: trips coming up, tables to book and
// trips to rate. Messages from other travelers need Community.
function buildItems() {
  const items = [];
  const on = getNotifyPrefs();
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

export default function NotificationsPage() {
  const [items, setItems] = useState([]);
  const [read, setRead] = useState([]);
  const { supabase, user } = useAuth();
  const [activity, setActivity] = useState(null);
  useEffect(() => {
    if (!supabase || !user) return;
    const on = getNotifyPrefs();
    activityFor(supabase, user.id)
      .then((list) => setActivity(list.filter((a) => on[a.kind] !== false)))
      .catch(() => setActivity([]));
  }, [supabase, user]);
  useEffect(() => {
    setItems(buildItems());
    try {
      setRead(JSON.parse(localStorage.getItem(READ_KEY) ?? "[]"));
    } catch {}
  }, []);
  const markAll = () => {
    const ids = items.map((i) => i.id);
    setRead(ids);
    localStorage.setItem(READ_KEY, JSON.stringify(ids));
  };

  return (
    <PageShell width="max-w-[900px]">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className={h1}>Notifications</h1>
        {items.length > 0 && (
          <button type="button" onClick={markAll} className={btnOutline}>Mark all as read</button>
        )}
      </div>
      {items.length ? (
        <ul className="mt-6 space-y-3">
          {items.map((n) => {
            const unread = !read.includes(n.id);
            return (
              <li key={n.id} className={`${card} flex flex-wrap items-center justify-between gap-4 ${unread ? "border-l-4 border-l-marigold" : ""}`}>
                <div>
                  <p className="font-bold">{n.title}</p>
                  <p className="text-ink-muted">{n.body}</p>
                </div>
                <Link href={n.href} className="font-semibold text-link">{n.action}</Link>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="mt-6 rounded-md border-2 border-dashed border-field-border px-6 py-8 text-lg">You&apos;re all caught up.</p>
      )}
      {user && (
        <section className="mt-10">
          <h2 className="text-xl font-bold">From other travelers</h2>
          {activity === null ? (
            <p className="mt-2 text-ink-muted">Loading…</p>
          ) : activity.length ? (
            <ul className="mt-3 border-t border-line">
              {activity.map((a) => (
                <li key={a.id} className="flex items-start gap-3 border-b border-line py-3.5">
                  <Avatar profile={a.who} size={40} />
                  <div className="min-w-0">
                    <p>
                      {a.who?.username ? (
                        <Link href={`/u/${a.who.username}`} className="font-bold text-link">{displayName(a.who)}</Link>
                      ) : (
                        <strong>{displayName(a.who)}</strong>
                      )}{" "}
                      {a.kind === "follow" ? "started following you" : a.kind === "like" ? "liked your post" : "commented on your post"}
                      {a.post ? `: “${a.post}”` : ""}
                    </p>
                    {a.body && <p className="mt-1 text-ink-muted">{a.body}</p>}
                    <p className="text-sm text-ink-muted">{timeAgo(a.at)}</p>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-ink-muted">No follows, likes or comments in the last 30 days.</p>
          )}
        </section>
      )}
      <p className="mt-6 text-sm text-ink-muted">
        Reminders come from your trips.
        {user ? " Activity from other travelers covers the last 30 days." : " Log in to see follows, likes and comments from other travelers."}
      </p>
    </PageShell>
  );
}
