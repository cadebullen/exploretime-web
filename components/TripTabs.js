"use client";

import Link from "next/link";
import { dayPath, tripPath } from "@/lib/storage";

// Trip sections from the design. "plan" is the day-by-day plan.
export const TRIP_SECTIONS = [
  ["plan", "Plan"],
  ["route", "Route"],
  ["today", "Today"],
  ["checklist", "Checklist"],
  ["essentials", "Essentials and tips"],
  ["budget", "Budget"],
  ["travelers", "Travelers"],
];

export default function TripTabs({ trip, current }) {
  return (
    <nav aria-label="Trip sections" className="no-scrollbar flex gap-0 overflow-x-auto print:hidden">
      {TRIP_SECTIONS.map(([key, label]) => {
        const on = key === current;
        return (
          <Link
            key={key}
            href={key === "plan" ? dayPath(trip, 1) : tripPath(trip, key)}
            aria-current={on ? "page" : undefined}
            className={`shrink-0 px-4 py-3 no-underline ${
              on
                ? "font-bold text-[#F1F4F2] shadow-[inset_0_-3px_0_#F0B429]"
                : "font-medium text-on-lagoon-muted hover:text-[#F1F4F2]"
            }`}
          >
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
