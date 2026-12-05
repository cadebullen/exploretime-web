"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import TempToggle from "@/components/TempToggle";
import ThemeToggle from "@/components/ThemeToggle";

// Site header from the design: navy in both themes, display-type logo, main
// links with a marigold underline on the current page, search, and the guest
// links (accounts aren't built yet, so everyone is a guest).
const LINKS = [
  { href: "/home", label: "Trips", match: ["/home", "/trips", "/onboarding"] },
  { href: "/explore", label: "Explore map", match: ["/explore"] },
  { href: "/community", label: "Community", match: ["/community", "/top-trips", "/profile"] },
  { href: "/recommendations", label: "Recommendations", match: ["/recommendations"] },
  { href: "/flights", label: "Flights", match: ["/flights"] },
];

export default function Navbar() {
  const pathname = usePathname() ?? "";
  const router = useRouter();
  const [q, setQ] = useState("");

  return (
    <header className="sticky top-0 z-50 bg-header font-sans text-[#F1F4F2]">
      <div className="mx-auto flex max-w-[1280px] flex-wrap items-center gap-3.5 px-8 py-3.5">
        <Link
          href="/home"
          className="font-display text-[32px] font-black leading-none text-[#F1F4F2] no-underline"
        >
          ExploreTime
        </Link>
        <nav aria-label="Main" className="flex flex-auto flex-wrap">
          {LINKS.map((l) => {
            const current = l.match.some((m) => pathname.startsWith(m));
            return (
              <Link
                key={l.href}
                href={l.href}
                aria-current={current ? "page" : undefined}
                className={`px-2.5 py-3 no-underline ${
                  current
                    ? "font-semibold text-[#F1F4F2] shadow-[inset_0_-3px_0_#F0B429]"
                    : "font-medium text-[#C7D2DD] hover:text-[#F1F4F2]"
                }`}
              >
                {l.label}
              </Link>
            );
          })}
        </nav>
        <form
          role="search"
          aria-label="Search ExploreTime"
          onSubmit={(e) => {
            e.preventDefault();
            router.push(`/search?q=${encodeURIComponent(q.trim())}`);
          }}
          className="flex min-w-[150px] flex-[0_1_200px] items-center rounded-full bg-paper py-0.5 pl-3.5 pr-0.5"
        >
          <label htmlFor="navq" className="sr-only">
            Search your trips and places
          </label>
          <input
            id="navq"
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
        <TempToggle />
        <ThemeToggle />
        <div className="flex items-center gap-2">
          <Link href="/login" className="px-3.5 py-3 font-semibold text-[#F1F4F2] no-underline">
            Log in
          </Link>
          <Link href="/signup" className="rounded-full bg-marigold px-5 py-3 font-bold text-[#132238] no-underline">
            Create account
          </Link>
        </div>
      </div>
    </header>
  );
}
