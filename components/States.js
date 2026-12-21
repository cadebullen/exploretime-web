"use client";

import { useIsClient } from "@/lib/useClient";

import { useState } from "react";
import Link from "next/link";
import { useAuth } from "@/components/AuthProvider";
import { btnPrimary } from "@/lib/ui";

// Shared states from the design's "Empty, loading and error states" screen.

// Grey blocks in the shape of what's loading. Screen readers hear the label.
export function Skeleton({ className = "" }) {
  return <span aria-hidden="true" className={`block animate-pulse rounded-md bg-line motion-reduce:animate-none ${className}`} />;
}

export function LoadingTrips({ label = "Loading your trips…" }) {
  return (
    <div role="status" aria-label={label}>
      <Skeleton className="h-14 w-64" />
      <Skeleton className="mt-3 h-5 w-80 max-w-full" />
      <div className="mt-7 flex gap-5 overflow-hidden">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-[420px] w-[320px] shrink-0" />
        ))}
      </div>
    </div>
  );
}

// Lagoon band and two columns, while a trip page reads its trip.
export function LoadingTripPage() {
  return (
    <div role="status" aria-label="Loading the trip…">
      <div className="bg-lagoon">
        <div className="mx-auto max-w-[1280px] min-[1800px]:max-w-[1600px] px-4 pb-7 pt-6 sm:px-8">
          <span aria-hidden="true" className="block h-6 w-96 max-w-full animate-pulse rounded-md bg-white/15 motion-reduce:animate-none" />
          <span aria-hidden="true" className="mt-6 block h-20 w-72 max-w-full animate-pulse rounded-md bg-white/15 motion-reduce:animate-none" />
        </div>
      </div>
      <div className="mx-auto flex max-w-[1280px] min-[1800px]:max-w-[1600px] flex-wrap gap-8 px-4 pt-9 sm:px-8">
        <div className="min-w-0 flex-[999_1_560px] space-y-4">
          <Skeleton className="h-12 w-72" />
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-20 w-full" />
          ))}
        </div>
        <div className="flex-[1_1_320px] space-y-4">
          <Skeleton className="h-56 w-full" />
          <Skeleton className="h-40 w-full" />
        </div>
      </div>
    </div>
  );
}

// "Your Lisbon plan is only on this device." For signed-out visitors when
// accounts are on. Hidden for the rest of the visit once dismissed.
export function DeviceOnlyBanner({ city }) {
  const { configured, loading, user } = useAuth();
  const [hidden, setHidden] = useState(false);
  const isClient = useIsClient();
  const dismissed = hidden || (isClient && readDismissed());
  if (!configured || loading || user || dismissed) return null;
  return (
    <div role="note" className="mb-8 flex flex-wrap items-center gap-3 rounded-md bg-marigold-tint px-4 py-3.5">
      <p className="min-w-0 flex-1">
        Your {city} plan is only on this device. Create an account to keep it and open it anywhere.
      </p>
      <Link href={`/signup?next=${isClient ? encodeURIComponent(window.location.pathname) : "/trips"}`} className={btnPrimary}>
        Create account
      </Link>
      <button
        type="button"
        onClick={() => {
          setHidden(true);
          try {
            sessionStorage.setItem("hideDeviceOnly", "1");
          } catch {}
        }}
        className="min-h-11 font-semibold text-link underline"
      >
        Not now
      </button>
    </div>
  );
}

function readDismissed() {
  try {
    return sessionStorage.getItem("hideDeviceOnly") === "1";
  } catch {
    return false;
  }
}
