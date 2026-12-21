"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import TempToggle from "@/components/TempToggle";
import ThemeToggle from "@/components/ThemeToggle";
import AccountMenu from "@/components/AccountMenu";
import NotificationBell from "@/components/NotificationBell";

// Site header from the design: navy in both themes, display-type logo, main
// links with a marigold underline on the current page, search, and the guest
// links, or your account menu when you're signed in. Below 1280px it
// all moves into a menu, since it doesn't fit on one row.
const LINKS = [
  { href: "/trips", label: "Trips", match: ["/trips"] },
  { href: "/explore", label: "Explore map", match: ["/explore"] },
  { href: "/community", label: "Community", match: ["/community", "/top-trips", "/profile"] },
  { href: "/recommendations", label: "Recommendations", match: ["/recommendations"] },
  { href: "/flights", label: "Flights", match: ["/flights"] },
];

export default function Navbar() {
  const pathname = usePathname() ?? "";
  const router = useRouter();
  const [q, setQ] = useState("");

  // The phone menu closes when the page changes: it's open only for the
  // page it was opened on.
  const [openOn, setOpenOn] = useState(null);
  const open = openOn === pathname;
  const setOpen = (v) => setOpenOn((cur) => ((typeof v === "function" ? v(cur === pathname) : v) ? pathname : null));
  useEffect(() => {
    if (!open) return;
    const onKey = (e) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const links = (vertical) =>
    LINKS.map((l) => {
      const current = l.match.some((m) => pathname.startsWith(m));
      return (
        <Link
          key={l.href}
          href={l.href}
          aria-current={current ? "page" : undefined}
          className={`no-underline ${vertical ? "block border-b border-[#2B3E5C] px-1 py-3.5 text-lg" : "px-2.5 py-3"} ${
            current
              ? `font-semibold text-[#F1F4F2] ${vertical ? "shadow-[inset_4px_0_0_#F0B429] pl-4" : "shadow-[inset_0_-3px_0_#F0B429]"}`
              : "font-medium text-[#C7D2DD] hover:text-[#F1F4F2]"
          }`}
        >
          {l.label}
        </Link>
      );
    });

  const searchForm = (id) => (
    <form
      role="search"
      aria-label="Search ExploreTime"
      onSubmit={(e) => {
        e.preventDefault();
        router.push(`/search?q=${encodeURIComponent(q.trim())}`);
      }}
      className="flex min-w-[150px] flex-1 items-center rounded-full bg-paper py-0.5 pl-3.5 pr-0.5"
    >
      <label htmlFor={id} className="sr-only">
        Search your trips and places
      </label>
      <input
        id={id}
        type="search"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Search"
        className="min-w-0 flex-1 border-0 bg-transparent py-2 text-[15px] text-ink outline-none"
      />
      <button
        type="submit"
        aria-label="Search"
        className="flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-full bg-ink-surface text-[#F1F4F2]"
      >
        <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
      </button>
    </form>
  );

  return (
    <header className="sticky top-0 z-50 bg-header font-sans text-[#F1F4F2] print:hidden">
      <div className="mx-auto flex max-w-[1280px] min-[1800px]:max-w-[1600px] items-center gap-3.5 px-4 py-3 sm:px-8 sm:py-3.5">
        <Link
          href="/trips"
          className="font-display text-[28px] font-black leading-none text-[#F1F4F2] no-underline sm:text-[32px]"
        >
          ExploreTime
        </Link>

        {/* Wide screens: everything in one row */}
        <nav aria-label="Main" className="hidden flex-auto xl:flex">
          {links(false)}
        </nav>
        <div className="hidden items-center gap-3 xl:flex">
          <Link
            href="/search"
            aria-label="Search"
            className="flex h-11 w-11 items-center justify-center rounded-full bg-paper text-ink no-underline"
          >
            <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
          </Link>
          <TempToggle />
          <ThemeToggle />
          <NotificationBell />
          <AccountMenu />
        </div>

        {/* Phones and tablets: theme toggle and a menu button */}
        <div className="ml-auto flex items-center gap-2 xl:hidden">
          <NotificationBell />
          <ThemeToggle />
          <button
            type="button"
            onClick={() => setOpen((o) => !o)}
            aria-expanded={open}
            aria-controls="mobile-menu"
            aria-label={open ? "Close menu" : "Open menu"}
            className="flex h-11 w-11 items-center justify-center rounded-full border border-[#3A4D6B] text-[#F1F4F2]"
          >
            <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
              {open ? <path d="M6 6l12 12M18 6L6 18" /> : <path d="M4 7h16M4 12h16M4 17h16" />}
            </svg>
          </button>
        </div>
      </div>

      {open && (
        <div id="mobile-menu" className="max-h-[calc(100vh-68px)] overflow-y-auto border-t border-[#2B3E5C] px-4 pb-6 pt-2 sm:px-8 xl:hidden">
          <nav aria-label="Main">{links(true)}</nav>
          <div className="mt-4 flex">{searchForm("navq-m")}</div>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <TempToggle />
            <AccountMenu stacked />
          </div>
        </div>
      )}
    </header>
  );
}
