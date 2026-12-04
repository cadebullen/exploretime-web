"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import TempToggle from "@/components/TempToggle";
import ThemeToggle from "@/components/ThemeToggle";

// Site header from the design: navy in both themes, display-type logo, main
// links with a marigold underline on the current page. Links are added here
// as their pages are built.
const LINKS = [{ href: "/home", label: "Trips", match: ["/home", "/trips"] }];

export default function Navbar() {
  const pathname = usePathname() ?? "";

  return (
    <header className="sticky top-0 z-50 bg-header text-[#F1F4F2] font-sans">
      <div className="mx-auto flex max-w-[1280px] flex-wrap items-center gap-3.5 px-8 py-3.5">
        <Link
          href="/home"
          className="font-display text-[32px] font-black leading-none text-[#F1F4F2] no-underline"
        >
          ExploreTime
        </Link>
        <nav aria-label="Main" className="flex flex-1 flex-wrap">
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
        <TempToggle />
        <ThemeToggle />
      </div>
    </header>
  );
}
