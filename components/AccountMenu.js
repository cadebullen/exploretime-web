"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import Avatar from "@/components/Avatar";
import { initials } from "@/lib/travelers";
import { useSignOut } from "@/lib/useSignOut";

// Right side of the header: Log in / Create account for guests, or the
// signed-in person's picture with a menu. `stacked` is the phone menu layout.
export default function AccountMenu({ stacked = false }) {
  const { configured, loading, user, profile } = useAuth();
  const { signOut, signingOut } = useSignOut();
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    if (!open) return;
    const close = (e) => {
      if (e.type === "keydown" ? e.key === "Escape" : !ref.current?.contains(e.target)) setOpen(false);
    };
    window.addEventListener("mousedown", close);
    window.addEventListener("keydown", close);
    return () => {
      window.removeEventListener("mousedown", close);
      window.removeEventListener("keydown", close);
    };
  }, [open]);

  if (configured && loading) return <span className="h-11 w-11" aria-hidden="true" />;

  if (!user) {
    return (
      <div className="flex items-center gap-2">
        <Link href="/login" className="whitespace-nowrap px-3.5 py-3 font-semibold text-[#F1F4F2] no-underline">
          Log in
        </Link>
        <Link href="/signup" className="whitespace-nowrap rounded-full bg-marigold px-5 py-3 font-bold text-[#132238] no-underline">
          Create account
        </Link>
      </div>
    );
  }

  const name = profile?.display_name || profile?.username || user.email;
  // The button shows initials when there's no picture. Its name starts with
  // them, so people using voice control can say what they see.
  const shown = profile?.avatar_url ? "" : initials(profile?.display_name || profile?.username || "");
  const items = [
    ["/profile", "Your profile"],
    ["/notifications", "Notifications"],
    ["/settings", "Settings"],
  ];

  if (stacked) {
    return (
      <div className="w-full">
        <div className="flex items-center gap-3 py-2">
          <Avatar profile={profile} size={44} />
          <span className="min-w-0">
            <strong className="block truncate text-[#F1F4F2]">{name}</strong>
            {profile?.username && <span className="text-sm text-[#C7D2DD]">@{profile.username}</span>}
          </span>
        </div>
        <nav aria-label="Account" className="mt-1">
          {items.map(([href, label]) => (
            <Link key={href} href={href} className="block border-b border-[#2B3E5C] py-3 text-[#C7D2DD] no-underline hover:text-[#F1F4F2]">
              {label}
            </Link>
          ))}
          <button type="button" onClick={signOut} disabled={signingOut} className="w-full py-3 text-left font-semibold text-[#F1F4F2]">
            {signingOut ? "Signing out…" : "Sign out"}
          </button>
        </nav>
      </div>
    );
  }

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`${shown ? `${shown}, account` : "Account"} menu for ${name}`}
        className="flex h-11 w-11 items-center justify-center rounded-full ring-2 ring-transparent hover:ring-marigold"
      >
        <Avatar profile={profile} size={40} />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-[52px] z-50 min-w-[240px] rounded-md border border-line bg-surface p-1.5 text-ink shadow-pop">
          <p className="border-b border-line px-3 pb-2.5 pt-1.5">
            <strong className="block truncate">{name}</strong>
            {profile?.username ? (
              <span className="text-sm text-ink-muted">@{profile.username}</span>
            ) : (
              <Link href="/profile" className="text-sm font-semibold text-link">Pick a username</Link>
            )}
          </p>
          {items.map(([href, label]) => (
            <Link key={href} href={href} role="menuitem" onClick={() => setOpen(false)} className="block rounded-sm px-3 py-2.5 text-ink no-underline hover:bg-paper">
              {label}
            </Link>
          ))}
          <button type="button" role="menuitem" onClick={signOut} disabled={signingOut} className="w-full rounded-sm px-3 py-2.5 text-left hover:bg-paper">
            {signingOut ? "Signing out…" : "Sign out"}
          </button>
        </div>
      )}
    </div>
  );
}
