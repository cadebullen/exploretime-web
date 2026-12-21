"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/components/AuthProvider";
import { unreadCount, watchNotifications } from "@/lib/notifications";

export const NOTIFICATIONS_READ_EVENT = "exploretime:notifications-read";

// Header bell for signed-in people, with the number of unread
// notifications. Updates live and when the Notifications page marks them read.
export default function NotificationBell() {
  const { user, supabase } = useAuth();
  const [count, setCount] = useState(0);

  useEffect(() => {
    if (!user || !supabase) return;
    let alive = true;
    const load = () =>
      unreadCount(supabase)
        .then((n) => alive && setCount(n))
        .catch(() => {});
    load();
    const stop = watchNotifications(supabase, user.id, load);
    window.addEventListener(NOTIFICATIONS_READ_EVENT, load);
    return () => {
      alive = false;
      stop();
      window.removeEventListener(NOTIFICATIONS_READ_EVENT, load);
    };
  }, [user, supabase]);

  if (!user) return null;
  const label = count ? `Notifications, ${count} unread` : "Notifications";
  return (
    <Link href="/notifications" aria-label={label} title={label} className="relative flex h-11 w-11 items-center justify-center rounded-full bg-paper text-ink no-underline">
      <svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
        <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
      </svg>
      {count > 0 && (
        <span className="absolute -right-1 -top-1 min-w-[20px] rounded-full border-2 border-header bg-marigold px-1 text-center text-[11px] font-extrabold leading-4 text-[#132238]">
          {count > 99 ? "99+" : count}
        </span>
      )}
    </Link>
  );
}
