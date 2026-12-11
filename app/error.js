"use client";

import Link from "next/link";
import PageShell from "@/components/PageShell";
import { btnOutline, btnPrimary } from "@/lib/ui";

// Error state from the design: say what happened and what to do next.
export default function Error({ reset }) {
  return (
    <PageShell width="max-w-[760px]">
      <h1 className="font-display text-[clamp(48px,7vw,72px)] font-extrabold leading-none">Something went wrong on this page</h1>
      <p className="mt-3 text-ink-muted">Your trips are still saved. Try again, or go back to your trips.</p>
      <div className="mt-6 flex flex-wrap gap-3">
        <button type="button" onClick={reset} className={btnPrimary}>Try again</button>
        <Link href="/trips" className={btnOutline}>Go to your trips</Link>
      </div>
    </PageShell>
  );
}
