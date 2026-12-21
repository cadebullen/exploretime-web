"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Avatar from "@/components/Avatar";
import { useAuth } from "@/components/AuthProvider";
import { displayName, friendlyError, timeAgo } from "@/lib/social";
import {
  accountTripId,
  accountStopId,
  listSuggestions,
  watchSuggestions,
  decideSuggestion,
  withdrawSuggestion,
  suggest,
} from "@/lib/tripSharing";
import { getDayActivities } from "@/lib/storage";
import { dayKey } from "@/lib/utils";
import { btnInk, btnOutline, input } from "@/lib/ui";

// The account id of every stop on the trip → { name, day }, so a suggestion
// about a stop can name it.
function stopIndex(trip, days) {
  const map = {};
  days.forEach((d, n) => {
    const key = dayKey(d.date);
    getDayActivities(trip, key).forEach((stop, i) => {
      if (!stop || typeof stop !== "object") return;
      const id = accountStopId(trip.id, key, i);
      if (id) map[id] = { name: stop.name, day: n + 1 };
    });
  });
  return map;
}

// The raw index of a planned stop in its day's stored list.
export function stopIdFor(trip, key, stop) {
  const i = getDayActivities(trip, key).findIndex((s) => s && typeof s === "object" && s.id === stop.id);
  return i < 0 ? null : accountStopId(trip.id, key, i);
}

function describe(s, stops, dayOf) {
  const day = s.day ? dayOf(s.day) : null;
  const stop = stops[s.item_id];
  const stopName = stop?.name ?? s.payload?.changes?.name ?? "a stop";
  switch (s.kind) {
    case "add_stop":
      return `Add ${s.payload?.stop?.name ?? "a place"}${day ? ` to ${day}` : ""}`;
    case "remove_stop":
      return `Take ${stopName} off${stop ? ` Day ${stop.day}` : " the plan"}`;
    case "edit_stop": {
      const c = s.payload?.changes ?? {};
      const what = [c.name && `rename it ${c.name}`, c.timeBlock && `move it to the ${c.timeBlock.toLowerCase()}`, c.fixedTime != null && `set it for ${typeof c.fixedTime === "number" ? new Date(2000, 0, 1, Math.floor(c.fixedTime / 60), c.fixedTime % 60).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }) : c.fixedTime}`, c.note && `note: "${c.note}"`].filter(Boolean);
      return `Change ${stopName}${what.length ? `: ${what.join(", ")}` : ""}`;
    }
    default:
      return day ? `Comment on ${day}` : "Comment";
  }
}

// Suggestions on a shared trip.
// - Owner and editors (mode "edit"): pending suggestions with Accept / Decline.
// - Suggesters (mode "suggest"): suggest taking a stop off this day or leave
//   a comment, and withdraw their own pending ones.
// Live: updates when anyone adds, decides or withdraws one.
export default function SuggestionsPanel({ trip, days, currentKey, saved = [], mode, onCount, refreshKey = 0 }) {
  const { user, supabase } = useAuth();
  const tripId = trip.accountId ?? accountTripId(trip.id);
  const [list, setList] = useState(null);
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState(null);
  const [comment, setComment] = useState("");
  const [removeId, setRemoveId] = useState("");
  const [edit, setEdit] = useState({ stopId: "", timeBlock: "", fixedTime: "", note: "" });
  const [sent, setSent] = useState(null);

  const load = useCallback(async () => {
    if (!supabase || !tripId) return;
    try {
      setList(await listSuggestions(supabase, tripId));
    } catch (e) {
      setError(friendlyError(e));
    }
  }, [supabase, tripId]);

  useEffect(() => {
    load();
    if (!supabase || !tripId) return;
    return watchSuggestions(supabase, tripId, load);
  }, [load, supabase, tripId, refreshKey]);

  useEffect(() => onCount?.(list?.length ?? 0), [list, onCount]);

  const stops = useMemo(() => stopIndex(trip, days), [trip, days, list]); // eslint-disable-line react-hooks/exhaustive-deps
  const dayOf = (key) => {
    const n = days.findIndex((d) => dayKey(d.date) === key);
    return n < 0 ? key : `Day ${n + 1}`;
  };

  const act = async (id, fn) => {
    setBusy(id);
    setError(null);
    try {
      await fn();
      await load();
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(null);
    }
  };

  if (!tripId || !user) return null;

  const mine = (list ?? []).filter((s) => s.author?.id === user.id);
  const shown = mode === "edit" ? list ?? [] : mine;
  // Organizers only see the panel when something is waiting.
  if (mode === "edit" && !shown.length) return null;
  // This day's first.
  const sorted = [...shown].sort((a, b) => (b.day === currentKey) - (a.day === currentKey));

  const sendComment = (e) => {
    e.preventDefault();
    const message = comment.trim();
    if (!message) return;
    act("comment", async () => {
      await suggest(supabase, tripId, { kind: "comment", day: currentKey, message });
      setComment("");
      setSent("Comment sent.");
    });
  };

  const sendRemove = (e) => {
    e.preventDefault();
    const stop = saved.find((s) => s.id === removeId);
    const itemId = stop && stopIdFor(trip, currentKey, stop);
    if (!itemId) return setError("That stop hasn't saved to the trip yet. Try again in a moment.");
    act("remove", async () => {
      await suggest(supabase, tripId, { kind: "remove_stop", itemId });
      setRemoveId("");
      setSent(`Suggested taking ${stop.name} off.`);
    });
  };

  const sendEdit = (e) => {
    e.preventDefault();
    const stop = saved.find((s) => s.id === edit.stopId);
    const itemId = stop && stopIdFor(trip, currentKey, stop);
    if (!itemId) return setError("That stop hasn't saved to the trip yet. Try again in a moment.");
    const changes = {};
    if (edit.timeBlock) changes.timeBlock = edit.timeBlock;
    if (edit.fixedTime) {
      const [h, m] = edit.fixedTime.split(":").map(Number);
      changes.fixedTime = h * 60 + m;
    }
    if (edit.note.trim()) changes.note = edit.note.trim();
    if (!Object.keys(changes).length) return setError("Pick a new time of day, a time, or write a note.");
    act("edit", async () => {
      await suggest(supabase, tripId, { kind: "edit_stop", itemId, changes });
      setEdit({ stopId: "", timeBlock: "", fixedTime: "", note: "" });
      setSent(`Suggested a change to ${stop.name}.`);
    });
  };

  return (
    <section aria-labelledby="sugg-h" className="rounded-md border border-line bg-surface p-[22px] print:hidden">
      <h2 id="sugg-h" className="flex items-center gap-2 text-lg font-bold">
        {mode === "edit" ? "Suggestions" : "Your suggestions"}
        {shown.length > 0 && (
          <span className="rounded-full bg-marigold px-2 py-0.5 text-sm font-bold text-[#132238]">{shown.length}</span>
        )}
      </h2>

      {sorted.length > 0 && (
        <ul className="mt-2">
          {sorted.map((s) => (
            <li key={s.id} className="border-b border-line py-3 last:border-0">
              <div className="flex items-start gap-3">
                <Avatar profile={s.author} size={32} />
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">{describe(s, stops, dayOf)}</p>
                  {s.message && <p className="mt-0.5 text-ink">{s.message}</p>}
                  <p className="text-sm text-ink-muted">
                    {s.author?.id === user.id ? "You" : displayName(s.author)}, {timeAgo(s.created_at)}
                  </p>
                </div>
              </div>
              <div className="mt-2 flex flex-wrap gap-2 pl-11">
                {mode === "edit" ? (
                  <>
                    {s.kind !== "comment" && (
                      <button type="button" disabled={busy === s.id} onClick={() => act(s.id, () => decideSuggestion(supabase, s.id, true))} className={`${btnInk} min-h-10 px-4 py-1.5 text-sm`}>
                        Accept
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={busy === s.id}
                      onClick={() => act(s.id, () => decideSuggestion(supabase, s.id, s.kind === "comment"))}
                      className={`${btnOutline} min-h-10 px-4 py-1.5 text-sm`}
                    >
                      {s.kind === "comment" ? "Mark as read" : "Decline"}
                    </button>
                  </>
                ) : (
                  <button type="button" disabled={busy === s.id} onClick={() => act(s.id, () => withdrawSuggestion(supabase, s.id))} className="min-h-10 text-sm font-semibold text-link underline">
                    Withdraw
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      {mode === "suggest" && (
        <div className="mt-4 space-y-4">
          <p className="text-sm text-ink-muted">To suggest a place, use Suggest on the ideas below this plan.</p>
          {saved.length > 0 && (
            <form onSubmit={sendRemove} className="flex flex-col gap-1.5">
              <label htmlFor="sugg-remove" className="text-sm font-semibold">Suggest taking a stop off</label>
              <div className="flex gap-2">
                <select id="sugg-remove" value={removeId} onChange={(e) => setRemoveId(e.target.value)} className={`${input} min-w-0 flex-1`}>
                  <option value="">Pick a stop…</option>
                  {saved.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
                <button type="submit" disabled={!removeId || busy === "remove"} className={btnOutline}>
                  Suggest
                </button>
              </div>
            </form>
          )}
          {saved.length > 0 && (
            <form onSubmit={sendEdit} className="space-y-2 rounded-md bg-paper p-4">
              <label htmlFor="sugg-edit" className="text-sm font-semibold">Suggest a change to a stop</label>
              <select id="sugg-edit" value={edit.stopId} onChange={(e) => setEdit({ ...edit, stopId: e.target.value })} className={input}>
                <option value="">Pick a stop…</option>
                {saved.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
              {edit.stopId && (
                <>
                  <div className="flex flex-wrap gap-2">
                    <label className="flex flex-[1_1_160px] flex-col gap-1 text-sm font-semibold">
                      Time of day
                      <select value={edit.timeBlock} onChange={(e) => setEdit({ ...edit, timeBlock: e.target.value })} className={`${input} font-normal`}>
                        <option value="">No change</option>
                        {["Morning", "Afternoon", "Evening"].map((b) => (
                          <option key={b} value={b}>
                            {b}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="flex flex-[1_1_140px] flex-col gap-1 text-sm font-semibold">
                      Set time
                      <input type="time" value={edit.fixedTime} onChange={(e) => setEdit({ ...edit, fixedTime: e.target.value })} className={`${input} font-normal`} />
                    </label>
                  </div>
                  <label className="flex flex-col gap-1 text-sm font-semibold">
                    Note on the stop
                    <input value={edit.note} onChange={(e) => setEdit({ ...edit, note: e.target.value })} maxLength={500} placeholder="e.g. Book the 2pm tour" className={`${input} font-normal`} />
                  </label>
                  <button type="submit" disabled={busy === "edit"} className={btnOutline}>
                    Suggest this change
                  </button>
                </>
              )}
            </form>
          )}
          <form onSubmit={sendComment} className="flex flex-col gap-1.5">
            <label htmlFor="sugg-comment" className="text-sm font-semibold">Leave a comment on this day</label>
            <textarea id="sugg-comment" rows={2} value={comment} onChange={(e) => setComment(e.target.value)} className={input} placeholder="e.g. Could we start later? The museum opens at 10." />
            <button type="submit" disabled={!comment.trim() || busy === "comment"} className={`${btnInk} self-start`}>
              Send comment
            </button>
          </form>
          {sent && (
            <p role="status" className="text-sm font-semibold text-lagoon-deep">
              {sent} The organizer will see it.
            </p>
          )}
        </div>
      )}

      {error && (
        <p role="alert" className="mt-3 font-semibold text-danger">
          {error}
        </p>
      )}
    </section>
  );
}
