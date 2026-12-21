"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Avatar from "@/components/Avatar";
import { useAuth } from "@/components/AuthProvider";
import { displayName, friendlyError } from "@/lib/social";
import {
  ROLES,
  ROLE_LABELS,
  roleOf,
  accountTripId,
  createInvite,
  listInvites,
  revokeInvite,
  listMembers,
  setMemberRole,
  removeMember,
} from "@/lib/tripSharing";
import { SYNCED_EVENT } from "@/lib/sync";
import { deleteTrip } from "@/lib/storage";
import { btnInk, btnOutline, card, h1, h2, input } from "@/lib/ui";

const ROLE_HELP = {
  viewer: "Sees the plan and every change as it happens.",
  suggester: "Sees the plan and suggests changes for you to accept or decline.",
  editor: "Changes the plan directly, like you.",
};

const until = (iso) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });

function CopyButton({ text }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setCopied(true);
          setTimeout(() => setCopied(false), 2000);
        } catch {}
      }}
      className={btnInk}
    >
      {copied ? "Copied" : "Copy link"}
    </button>
  );
}

// Who's on a trip in the account, and (for the owner) inviting people with a
// link and a role. onPeople([{ id, name }]) reports everyone, for pickers
// elsewhere on the page.
export default function TripPeople({ trip, onPeople }) {
  const router = useRouter();
  const { user, profile, supabase } = useAuth();
  const role = roleOf(trip);
  const isOwner = role === "owner";
  const tripId = trip.accountId ?? accountTripId(trip.id);
  const [loadedPeople, setPeople] = useState(null); // { owner, members }
  const [invites, setInvites] = useState([]);
  const [newRole, setNewRole] = useState("editor");
  const [made, setMade] = useState(null); // the invite just created
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  // A trip that isn't in the account yet has just you.
  const justYou = useMemo(() => ({ owner: isOwner ? profile : null, members: [] }), [isOwner, profile]);
  const people = supabase && tripId ? loadedPeople : justYou;

  const load = useCallback(() => {
    if (!supabase || !tripId) return Promise.resolve();
    return Promise.all([listMembers(supabase, tripId), isOwner ? listInvites(supabase, tripId) : []]).then(
      ([p, i]) => {
        setPeople(p);
        setInvites(i);
      },
      (e) => setError(friendlyError(e)),
    );
  }, [supabase, tripId, isOwner]);

  useEffect(() => {
    load();
    window.addEventListener(SYNCED_EVENT, load);
    return () => window.removeEventListener(SYNCED_EVENT, load);
  }, [load]);

  useEffect(() => {
    if (!people) return;
    const list = [people.owner, ...people.members.map((m) => m.profile)].filter(Boolean);
    onPeople?.(list.map((p) => ({ id: p.id ?? p.user_id, name: p.id === user?.id ? "You" : displayName(p) })));
  }, [people, user, onPeople]);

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

  const invite = () =>
    run(async () => {
      setMade(await createInvite(supabase, trip.id, newRole));
    });

  const leave = () => {
    if (!window.confirm(`Leave ${trip.destination.split(",")[0]}? You'll need a new invite to rejoin.`)) return;
    deleteTrip(trip.id);
    router.push("/trips");
  };

  const owner = people?.owner;
  const members = people?.members ?? [];

  return (
    <div className="space-y-8">
      <section>
        <h1 className={h1}>Who&apos;s going</h1>
        <ul className="mt-5 border-t border-line">
          {owner && (
            <li className="flex items-center gap-4 border-b border-line py-4">
              <Avatar profile={owner} size={44} />
              <div className="min-w-0 flex-1">
                <strong>{owner.id === user?.id ? "You" : displayName(owner)}</strong>
                <p className="text-sm text-ink-muted">Organizer</p>
              </div>
            </li>
          )}
          {members.map((m) => {
            const me = m.user_id === user?.id;
            return (
              <li key={m.user_id} className="flex flex-wrap items-center gap-4 border-b border-line py-4">
                <Avatar profile={m.profile} size={44} />
                <div className="min-w-0 flex-1">
                  <strong>{me ? "You" : displayName(m.profile)}</strong>
                  {!isOwner && <p className="text-sm text-ink-muted">{ROLE_LABELS[m.role]}</p>}
                </div>
                {isOwner && (
                  <>
                    <label className="flex items-center gap-2 text-sm font-semibold">
                      <span className="sr-only">What {displayName(m.profile)} can do</span>
                      <select
                        value={m.role}
                        disabled={busy}
                        onChange={(e) => run(() => setMemberRole(supabase, tripId, m.user_id, e.target.value))}
                        className={`${input} w-auto py-2 text-sm font-normal`}
                      >
                        {ROLES.map((r) => (
                          <option key={r} value={r}>
                            {ROLE_LABELS[r]}
                          </option>
                        ))}
                      </select>
                    </label>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        if (window.confirm(`Remove ${displayName(m.profile)} from this trip?`)) run(() => removeMember(supabase, tripId, m.user_id));
                      }}
                      className="min-h-11 text-sm font-semibold text-danger underline"
                    >
                      Remove
                    </button>
                  </>
                )}
              </li>
            );
          })}
        </ul>
        {people && !members.length && isOwner && <p className="mt-3 text-ink-muted">Just you so far. Invite people below.</p>}
        {!isOwner && (
          <div className="mt-5 flex flex-wrap items-center gap-3">
            <p className="text-ink-muted">You {ROLE_LABELS[role].toLowerCase()} this trip.</p>
            <button type="button" onClick={leave} className="min-h-11 rounded-full border border-danger px-5 font-semibold text-danger">
              Leave trip
            </button>
          </div>
        )}
      </section>

      {isOwner && (
        <section className={`${card} space-y-5`}>
          <div>
            <h2 className={h2}>Invite people</h2>
            <p className="mt-1 text-ink-muted">Make a link and send it any way you like. Whoever opens it joins with the role you pick.</p>
          </div>
          <fieldset>
            <legend className="text-sm font-semibold">They can</legend>
            <div className="mt-2 grid gap-2 sm:grid-cols-3">
              {ROLES.map((r) => (
                <label
                  key={r}
                  className={`flex cursor-pointer flex-col gap-1 rounded-md border p-4 ${newRole === r ? "border-lagoon bg-lagoon-tint" : "border-line bg-surface hover:border-ink"}`}
                >
                  <span className="flex items-center gap-2 font-bold">
                    <input type="radio" name="invite-role" value={r} checked={newRole === r} onChange={() => setNewRole(r)} className="accent-[var(--lagoon)]" />
                    {ROLE_LABELS[r].replace("Can ", "")}
                  </span>
                  <span className="text-sm text-ink-muted">{ROLE_HELP[r]}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <button type="button" onClick={invite} disabled={busy} className={`${btnInk} disabled:opacity-60`}>
            {busy ? "Making a link…" : "Make an invite link"}
          </button>

          {made && (
            <div className="rounded-md bg-lagoon-tint p-4">
              <p className="text-sm font-semibold text-lagoon-deep">
                New link, {ROLE_LABELS[made.role].toLowerCase()}, works until {until(made.expiresAt)}
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <input readOnly value={made.url} onFocus={(e) => e.target.select()} aria-label="Invite link" className={`${input} min-w-0 flex-1`} />
                <CopyButton text={made.url} />
              </div>
            </div>
          )}

          {invites.length > 0 && (
            <div>
              <h3 className="text-sm font-semibold">Links that still work</h3>
              <ul className="mt-1">
                {invites.map((i) => (
                  <li key={i.token} className="flex flex-wrap items-center gap-3 border-b border-line py-3 last:border-0">
                    <div className="min-w-0 flex-1">
                      <strong>{ROLE_LABELS[i.role]}</strong>
                      <p className="text-sm text-ink-muted">
                        Until {until(i.expiresAt)}, used {i.uses} time{i.uses === 1 ? "" : "s"}
                        {i.maxUses ? ` of ${i.maxUses}` : ""}
                      </p>
                    </div>
                    <CopyButton text={i.url} />
                    <button type="button" disabled={busy} onClick={() => run(() => revokeInvite(supabase, i.token))} className={btnOutline}>
                      Turn off
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}

      {error && (
        <p role="alert" className="font-semibold text-danger">
          {error}
        </p>
      )}
      {!tripId && isOwner && <p className="text-sm text-ink-muted">This trip saves to your account when you make the first link.</p>}
    </div>
  );
}
