"use client";

import { useEffect } from "react";
import { reportError } from "@/lib/reportError";
import "./globals.css";

// Last-resort error page, used when the root layout itself fails. It
// replaces the whole document, so it brings its own <html> and <body>.
export default function GlobalError({ error, reset }) {
  useEffect(() => reportError(error, "app error"), [error]);
  return (
    <html lang="en">
      <body className="min-h-screen bg-paper font-sans text-ink">
        <main className="mx-auto max-w-[760px] px-4 py-20 sm:px-8">
          <h1 className="font-display text-[clamp(44px,7vw,72px)] font-extrabold leading-none">ExploreTime hit a problem</h1>
          <p className="mt-3 text-lg text-ink-muted">Your trips are still saved in this browser. Try again, or reload the page.</p>
          <div className="mt-6 flex flex-wrap gap-3">
            <button type="button" onClick={reset} className="min-h-11 rounded-full bg-lagoon px-6 font-bold text-white">
              Try again
            </button>
            {/* A plain link: the app's router may be what broke. */}
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a href="/trips" className="inline-flex min-h-11 items-center rounded-full border border-ink px-6 font-bold text-ink no-underline">
              Go to your trips
            </a>
          </div>
        </main>
      </body>
    </html>
  );
}
