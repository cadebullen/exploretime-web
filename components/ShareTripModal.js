"use client";

import { useStored } from "@/lib/useClient";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/components/AuthProvider";
import { VISIBILITY, createPost, friendlyError } from "@/lib/social";
import { shareTrip } from "@/lib/shareTrip";
import { shareTripLink, listShareLinks, revokeShareLink, getGuestShare, revokeGuestShare } from "@/lib/shareLinks";
import { accountTripId } from "@/lib/tripSharing";
import { tripPath } from "@/lib/storage";
import { btnInk, btnOutline, btnPrimary, input, label } from "@/lib/ui";

const shortDay = (iso) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });

function CopyField({ url }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <input readOnly value={url} onFocus={(e) => e.target.select()} aria-label="Link" className={`${input} min-w-0 flex-1 text-sm`} />
      <button
        type="button"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(url);
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
          } catch {}
        }}
        className={btnInk}
      >
        {copied ? "Copied" : "Copy"}
      </button>
    </div>
  );
}

// View-only links. Signed in: live links that always show the plan as it
// is now (several can exist; each can be turned off). Signed out: one
// snapshot link per trip, refreshed by sharing again.
function ViewLinks({ trip }) {
  const { user, supabase, loading } = useAuth();
  const signedIn = Boolean(user);
  // Who's signed in, and the account library, can take a moment to load.
  // Until then a link would be made as if signed out.
  const ready = !loading && (!signedIn || Boolean(supabase));
  const [loadedLinks, setLinks] = useState([]); // signed in
  const [guest, setGuest] = useStored(() => getGuestShare(trip.id), [trip.id], null); // signed out
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const tripId = trip.accountId ?? accountTripId(trip.id);

  const links = tripId ? loadedLinks : [];
  const load = useCallback(() => {
    if (!signedIn) {
      setGuest(getGuestShare(trip.id));
      return Promise.resolve();
    }
    if (!tripId || !supabase) return Promise.resolve();
    return listShareLinks(supabase, tripId).then(setLinks, () => setLinks([]));
  }, [signedIn, supabase, tripId, trip.id, setGuest]);

  useEffect(() => {
    if (signedIn && tripId && supabase) listShareLinks(supabase, tripId).then(setLinks, () => setLinks([]));
  }, [signedIn, supabase, tripId]);

  const run = async (fn) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
      await load();
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  };

  const make = () => run(() => shareTripLink(supabase, trip.id, { signedIn }));

  return (
    <section aria-labelledby="links-h" className="space-y-3">
      <div>
        <h3 id="links-h" className="text-lg font-bold">View-only link</h3>
        <p className="text-sm text-ink-muted">
          Anyone with the link sees the day-by-day plan, without signing in. Never your budget, checklist, bookings or notes.
        </p>
      </div>

      {signedIn ? (
        <>
          {links.map((l) => (
            <div key={l.token} className="space-y-1.5">
              <CopyField url={l.url} />
              <p className="flex items-center justify-between text-sm text-ink-muted">
                <span>Made {shortDay(l.created_at)}. Always shows the plan as it is now.</span>
                <button type="button" disabled={busy} onClick={() => run(() => revokeShareLink(supabase, l.token))} className="font-semibold text-link underline">
                  Turn off
                </button>
              </p>
            </div>
          ))}
          <button type="button" disabled={busy || !ready} onClick={make} className={links.length ? btnOutline : btnPrimary}>
            {busy ? "Making a link…" : links.length ? "Make another link" : "Make a link"}
          </button>
        </>
      ) : (
        <>
          {guest && (
            <div className="space-y-1.5">
              <CopyField url={guest.url} />
              <p className="text-sm text-ink-muted">
                Shared {shortDay(guest.sharedAt)}. This link shows your plan as it was then; share again to update it. It stops
                working {shortDay(guest.expiresAt)} unless you update it.{" "}
                <Link href={`/signup?next=${encodeURIComponent(tripPath(trip, "travelers"))}`} className="font-semibold text-link">
                  Sign up
                </Link>{" "}
                to keep it updated automatically.
              </p>
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={busy || !ready} onClick={make} className={guest ? btnOutline : btnPrimary}>
              {busy ? "Sharing…" : guest ? "Update the link" : "Make a link"}
            </button>
            {guest && (
              <button type="button" disabled={busy || !ready} onClick={() => run(() => revokeGuestShare(trip.id))} className="min-h-11 px-2 font-semibold text-link underline">
                Turn off
              </button>
            )}
          </div>
        </>
      )}
      {error && (
        <p role="alert" className="font-semibold text-danger">
          {error}
        </p>
      )}
    </section>
  );
}

// "Share" on a trip: a view-only link for anyone; signed in, also who can
// find it in Community (with an optional post) and a way to invite people
// who can suggest or edit.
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
      <div className="max-h-[92vh] w-full max-w-lg space-y-6 overflow-y-auto rounded-md border border-line bg-surface p-4 text-ink shadow-pop sm:p-6" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-4">
          <h2 id="share-h" className="font-display text-[36px] font-extrabold leading-none">Share {city}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="flex h-11 w-11 items-center justify-center rounded-full border border-line">
            <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
        </div>

        <ViewLinks trip={trip} />

        <section aria-labelledby="invite-h" className="border-t border-line pt-5">
          <h3 id="invite-h" className="text-lg font-bold">Plan it together</h3>
          {user ? (
            <p className="mt-1 text-ink-muted">
              Invite people who can suggest changes or edit the plan with you.{" "}
              <Link href={tripPath(trip, "travelers")} className="font-semibold text-link" onClick={onClose}>
                Invite people
              </Link>
            </p>
          ) : (
            <p className="mt-1 text-ink-muted">
              <Link href={`/login?next=${encodeURIComponent(tripPath(trip, "travelers"))}`} className="font-semibold text-link">
                Log in
              </Link>{" "}
              to invite people who can suggest changes or edit, and to share with the community.
            </p>
          )}
        </section>

        {user && (
          <section aria-labelledby="vis-h" className="border-t border-line pt-5">
            <h3 id="vis-h" className="text-lg font-bold">Who can find it</h3>
            {done && visibility !== "private" ? (
              <div className="mt-2 space-y-3" role="status">
                <p>
                  Saved. {visibility === "public" ? "Anyone" : "People who follow you"} can find this trip{post.trim() ? ", and your post is in Community" : ""}.
                </p>
                <Link href={`/community/trip/${done}`} className={btnPrimary}>
                  See the shared page
                </Link>
              </div>
            ) : done ? (
              <p className="mt-2" role="status">
                Saved. Only you and people you invite can see this trip.
              </p>
            ) : (
              <form onSubmit={save} className="mt-2 space-y-4">
                <fieldset>
                  <legend className="sr-only">Who can find this trip</legend>
                  <div className="space-y-2">
                    {VISIBILITY.map(([value, text]) => (
                      <label key={value} className={`flex cursor-pointer items-center gap-3 rounded-md border px-4 py-3 ${visibility === value ? "border-marigold bg-marigold-tint" : "border-line"}`}>
                        <input type="radio" name="vis" value={value} checked={visibility === value} onChange={() => setVisibility(value)} className="h-5 w-5 accent-[var(--lagoon)]" />
                        <span className="font-semibold">{text}</span>
                      </label>
                    ))}
                  </div>
                </fieldset>
                {visibility !== "private" && (
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="share-post" className={label}>
                      Also post it to Community (optional)
                    </label>
                    <textarea id="share-post" rows={3} value={post} onChange={(e) => setPost(e.target.value)} maxLength={4000} placeholder="What would you tell a friend going there?" className={input} />
                  </div>
                )}
                {error && (
                  <p role="alert" className="font-semibold text-danger">
                    {error}
                  </p>
                )}
                <button type="submit" disabled={busy} className={`${btnPrimary} w-full`}>
                  {busy ? "Saving…" : "Save"}
                </button>
              </form>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
