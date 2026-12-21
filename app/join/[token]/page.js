"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import Avatar from "@/components/Avatar";
import { useAuth } from "@/components/AuthProvider";
import { displayName, friendlyError } from "@/lib/social";
import { previewInvite, acceptInvite, waitForTrip, ROLE_LABELS } from "@/lib/tripSharing";
import { getTrips, dayPath } from "@/lib/storage";
import { useCityPhoto } from "@/lib/useCityPhoto";
import { btnPrimary, btnOutline } from "@/lib/ui";

const day = (d) => new Date(`${d}T12:00:00`).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });

const WHAT = {
  viewer: "You'll see the plan and every change as it happens.",
  suggester: "You'll see the plan and can suggest stops and changes for the organizer to accept.",
  editor: "You'll be able to change the plan, just like the organizer.",
};

const WHY = {
  revoked: "The organizer turned this invite link off.",
  expired: "This invite link has expired.",
  used_up: "This invite link has been used as many times as the organizer allowed.",
};

// Invite landing (/join/<token>): who invited you to which trip and what
// you'll be able to do, then Join. Joining needs an account.
export default function JoinPage() {
  const { token } = useParams();
  const router = useRouter();
  const { configured, loading, user, supabase } = useAuth();
  const [invite, setInvite] = useState(undefined); // undefined loading, null missing
  const [state, setState] = useState({ busy: false, error: null, waiting: false });

  useEffect(() => {
    if (!supabase) return;
    previewInvite(supabase, token)
      .then(setInvite)
      .catch(() => setInvite(null));
  }, [supabase, token]);

  // A city photo once the preview includes the place id (asked for in HANDOFF).
  const photo = useCityPhoto(invite?.trip?.place_id ?? null, 1200);

  const join = async () => {
    setState({ busy: true, error: null, waiting: false });
    try {
      const tripId = await acceptInvite(supabase, token);
      setState({ busy: true, error: null, waiting: true });
      const localId = await waitForTrip(tripId);
      const trip = localId && getTrips().find((t) => t.id === localId);
      router.push(trip ? dayPath(trip, 1) : "/trips");
    } catch (e) {
      setState({ busy: false, error: friendlyError(e), waiting: false });
    }
  };

  const next = encodeURIComponent(`/join/${token}`);
  const city = invite?.trip?.destination?.split(",")[0];

  let body;
  if (!configured) {
    body = <p className="text-lg">Invites need the account service, which isn&apos;t set up on this copy of ExploreTime.</p>;
  } else if (invite === undefined || loading) {
    body = <p className="text-lg text-[#F1F4F2]/80">Opening your invite…</p>;
  } else if (invite === null) {
    body = (
      <>
        <h1 className="font-display text-[clamp(44px,7vw,80px)] font-black leading-[0.9]">This invite link doesn&apos;t exist</h1>
        <p className="mt-4 text-lg">Check that you copied the whole link, or ask the organizer for a new one.</p>
        <Link href="/trips" className="mt-6 inline-flex min-h-11 items-center rounded-full bg-[#F1F4F2] px-6 font-bold text-[#132238]">Go to your trips</Link>
      </>
    );
  } else {
    const who = displayName(invite.owner);
    body = (
      <>
        <div className="flex items-center gap-3">
          <Avatar profile={invite.owner} size={44} />
          <p className="text-lg">
            <strong>{who}</strong> invited you to
          </p>
        </div>
        <h1 className="mt-3 font-display text-[clamp(72px,12vw,160px)] font-black uppercase leading-[0.8]">{city}</h1>
        <p className="mt-5 text-xl">
          {day(invite.trip.start_date)} to {day(invite.trip.end_date)}
        </p>

        {invite.valid ? (
          <div className="mt-8 max-w-[560px] rounded-md bg-paper p-6 text-ink shadow-pop">
            <p className="inline-block rounded-full bg-lagoon-tint px-3 py-1 text-sm font-bold text-lagoon-deep">{ROLE_LABELS[invite.role]}</p>
            <p className="mt-3 text-lg">{WHAT[invite.role]}</p>
            {user ? (
              <>
                <button type="button" onClick={join} disabled={state.busy} className={`${btnPrimary} mt-5 w-full disabled:opacity-60`}>
                  {state.waiting ? "Getting the trip…" : state.busy ? "Joining…" : `Join ${city}`}
                </button>
                <p className="mt-3 text-sm text-ink-muted">Joining as {user.email}.</p>
              </>
            ) : (
              <>
                <p className="mt-4 text-ink-muted">Joining needs a free account, so {who} knows who&apos;s coming.</p>
                <div className="mt-4 flex flex-wrap gap-3">
                  <Link href={`/signup?next=${next}`} className={btnPrimary}>Sign up and join</Link>
                  <Link href={`/login?next=${next}`} className={btnOutline}>I have an account</Link>
                </div>
              </>
            )}
            {state.error && (
              <p role="alert" className="mt-3 font-semibold text-danger">
                {state.error}
              </p>
            )}
          </div>
        ) : (
          <div className="mt-8 max-w-[560px] rounded-md bg-paper p-6 text-ink shadow-pop">
            <p className="text-lg font-bold">{WHY[invite.reason] ?? "This invite link no longer works."}</p>
            <p className="mt-2 text-ink-muted">Ask {who} to send you a new one.</p>
          </div>
        )}
      </>
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-paper font-sans text-ink">
      <Navbar />
      <section className="relative isolate flex-1 bg-lagoon text-[#F1F4F2]">
        <div aria-hidden="true" className="absolute inset-0 -z-10 overflow-hidden">
          {photo && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={photo} alt="" className="h-full w-full object-cover" />
          )}
          <div className="absolute inset-0" style={{ background: "linear-gradient(90deg, rgba(8,54,54,.94) 0%, rgba(8,54,54,.7) 55%, rgba(8,54,54,.35) 100%)" }} />
        </div>
        <div className="mx-auto max-w-[1280px] px-4 pb-20 pt-[72px] sm:px-8">{body}</div>
      </section>
      <Footer />
    </div>
  );
}
