"use client";

import { useState } from "react";
import Link from "next/link";
import { useAuth } from "@/components/AuthProvider";
import { VISIBILITY, createPost } from "@/lib/social";
import { shareTrip } from "@/lib/shareTrip";
import { clearTripChanged } from "@/lib/storage";
import { btnPrimary, input, label } from "@/lib/ui";

// "Share" on a trip: who can see it, and an optional post to Community.
export default function ShareTripModal({ trip, onClose, onChanged }) {
  const { user, supabase } = useAuth();
  const [visibility, setVisibility] = useState(trip.visibility ?? "private");
  const [post, setPost] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(null); // cloud id after saving
  const [error, setError] = useState(null);
  const city = trip.destination.split(",")[0];

  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const cloudId = await shareTrip(supabase, user.id, trip.id, visibility);
      clearTripChanged(trip.id);
      if (post.trim() && visibility !== "private") {
        await createPost(supabase, user.id, { body: post, tripId: cloudId, destination: trip.destination, placeId: trip.placeId ?? null, tags: ["trip"] });
      }
      setDone(cloudId);
      onChanged?.({ ...trip, visibility, cloudId });
    } catch (err) {
      console.error("[Share]", err?.message);
      setError("Couldn't save that. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="share-h" className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4" onClick={onClose}>
      <div className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-md border border-line bg-surface p-4 text-ink shadow-pop sm:p-6" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-4">
          <h2 id="share-h" className="font-display text-[36px] font-extrabold leading-none">Share {city}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="flex h-11 w-11 items-center justify-center rounded-full border border-line">
            <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
        </div>

        {!user ? (
          <>
            <p className="mt-4 text-ink-muted">Log in to share trips with friends and the community.</p>
            <Link href={`/login?next=${encodeURIComponent(window.location.pathname)}`} className={`${btnPrimary} mt-5`}>Log in</Link>
          </>
        ) : done && visibility !== "private" ? (
          <div className="mt-4 space-y-3" role="status">
            <p>Saved. {visibility === "public" ? "Anyone" : "People who follow you"} can open this trip{post.trim() ? ", and your post is in Community" : ""}.</p>
            <Link href={`/community/trip/${done}`} className={btnPrimary}>See the shared page</Link>
          </div>
        ) : done ? (
          <p className="mt-4" role="status">Saved. Only you can see this trip.</p>
        ) : (
          <form onSubmit={save} className="mt-4 space-y-4">
            <fieldset>
              <legend className={label}>Who can see this trip</legend>
              <div className="mt-2 space-y-2">
                {VISIBILITY.map(([value, text]) => (
                  <label key={value} className={`flex cursor-pointer items-center gap-3 rounded-md border px-4 py-3 ${visibility === value ? "border-marigold bg-marigold-tint" : "border-line"}`}>
                    <input type="radio" name="vis" value={value} checked={visibility === value} onChange={() => setVisibility(value)} className="h-5 w-5 accent-[var(--lagoon)]" />
                    <span className="font-semibold">{text}</span>
                  </label>
                ))}
              </div>
              <p className="mt-2 text-sm text-ink-muted">Others see the plan and starting points, not your bookings, budget or notes.</p>
            </fieldset>
            {visibility !== "private" && (
              <div className="flex flex-col gap-1.5">
                <label htmlFor="share-post" className={label}>Also post it to Community (optional)</label>
                <textarea id="share-post" rows={3} value={post} onChange={(e) => setPost(e.target.value)} maxLength={4000} placeholder="What would you tell a friend going there?" className={input} />
              </div>
            )}
            {error && <p role="alert" className="font-semibold text-danger">{error}</p>}
            <button type="submit" disabled={busy} className={`${btnPrimary} w-full`}>{busy ? "Saving…" : "Save"}</button>
          </form>
        )}
      </div>
    </div>
  );
}
