"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import TripShell from "@/components/TripShell";
import { PlaceholderTag } from "@/components/Placeholder";
import { getTripData, saveTripData, dayPath, tripPath } from "@/lib/storage";
import { getTravelers, saveTravelers, initials } from "@/lib/travelers";
import { allStops } from "@/lib/tripPlan";
import { btnInk, btnOutline, card, h1, h2, input, label, bookedChip, toBookChip } from "@/lib/ui";

// The design's "Travelers": who's going, adding someone, voting on ideas and
// who's booking what. Saved per trip in this browser. Sending real invites
// needs accounts, so that part is a placeholder.
function Travelers({ trip }) {
  const [people, setPeople] = useState([]);
  const [ideas, setIdeas] = useState([]);
  const [owners, setOwners] = useState({});
  const [form, setForm] = useState({ name: "", email: "", can: "edit" });
  const [idea, setIdea] = useState("");
  const [bookings, setBookings] = useState([]);

  useEffect(() => {
    setPeople(getTravelers(trip));
    setIdeas(getTripData(trip, "ideas", []));
    setOwners(getTripData(trip, "bookingOwners", {}));
    setBookings(
      [
        { id: "flights", name: "Flights" },
        { id: "stay", name: "Somewhere to stay" },
        ...allStops(trip)
          .filter(({ stop }) => stop.reservable || stop.booked !== undefined)
          .map(({ day, stop }) => ({ id: stop.id, name: stop.name, day, booked: !!stop.booked })),
      ],
    );
  }, [trip]);

  const savePeople = (next) => {
    setPeople(next);
    saveTravelers(trip, next);
  };
  const saveIdeas = (next) => {
    setIdeas(next);
    saveTripData(trip, "ideas", next);
  };
  const saveOwners = (next) => {
    setOwners(next);
    saveTripData(trip, "bookingOwners", next);
  };

  return (
    <div className="flex flex-wrap items-start gap-12">
      <div className="min-w-0 flex-[999_1_560px] space-y-10">
        <section>
          <h1 className={h1}>Who&apos;s going</h1>
          <ul className="mt-5 border-t border-line">
            {people.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-4 border-b border-line py-4">
                <span className={`flex h-11 w-11 items-center justify-center rounded-full font-bold ${p.id === "you" ? "bg-marigold text-[#132238]" : "bg-ink-surface text-[#F1F4F2]"}`}>
                  {p.id === "you" ? "You" : initials(p.name)}
                </span>
                <div className="min-w-0 flex-1">
                  <strong>{p.id === "you" ? "You" : p.name}</strong>
                  <p className="text-sm text-ink-muted">
                    {p.id === "you" ? "Organizer" : p.email ? p.email : "Added by you"}
                  </p>
                </div>
                {p.id !== "you" && (
                  <>
                    <label className="flex items-center gap-2 text-sm font-semibold">
                      Can
                      <select
                        value={p.can}
                        onChange={(e) => savePeople(people.map((x) => (x.id === p.id ? { ...x, can: e.target.value } : x)))}
                        className={`${input} w-auto py-2 text-sm font-normal`}
                      >
                        <option value="edit">Edit the plan</option>
                        <option value="view">View only</option>
                      </select>
                    </label>
                    <button
                      type="button"
                      onClick={() => savePeople(people.filter((x) => x.id !== p.id))}
                      className="text-sm font-semibold text-danger underline"
                    >
                      Remove
                    </button>
                  </>
                )}
              </li>
            ))}
          </ul>
        </section>

        <form
          className={`${card} space-y-4`}
          onSubmit={(e) => {
            e.preventDefault();
            const name = form.name.trim();
            if (!name) return;
            savePeople([...people, { id: `p:${Date.now()}`, name, email: form.email.trim(), can: form.can, status: "going" }]);
            setForm({ name: "", email: "", can: "edit" });
          }}
        >
          <h2 className={h2}>Add someone</h2>
          <div className="flex flex-wrap gap-3">
            <div className="flex flex-[1_1_200px] flex-col gap-1.5">
              <label htmlFor="pname" className={label}>Name</label>
              <input id="pname" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={input} />
            </div>
            <div className="flex flex-[1_1_220px] flex-col gap-1.5">
              <label htmlFor="pemail" className={label}>Email (optional)</label>
              <input id="pemail" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className={input} />
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="pcan" className={label}>They can</label>
              <select id="pcan" value={form.can} onChange={(e) => setForm({ ...form, can: e.target.value })} className={input}>
                <option value="edit">Edit the plan</option>
                <option value="view">View only</option>
              </select>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button type="submit" className={btnInk}>Add to trip</button>
            <button type="button" disabled className={btnOutline}>Send invite</button>
            <PlaceholderTag>Invites need accounts, coming later</PlaceholderTag>
          </div>
        </form>

        <section>
          <h2 className="font-display text-[clamp(32px,4.5vw,40px)] font-extrabold leading-tight">Vote on ideas</h2>
          <p className="text-ink-muted">
            Jot down ideas and vote on them. Ideas with 2 or more votes are
            ready to add to a day.
          </p>
          <form
            className="mt-4 flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const name = idea.trim();
              if (!name) return;
              saveIdeas([...ideas, { id: `idea:${Date.now()}`, name, votes: 1 }]);
              setIdea("");
            }}
          >
            <input aria-label="New idea" value={idea} onChange={(e) => setIdea(e.target.value)} placeholder="e.g. Day trip to the coast" className={input} />
            <button type="submit" className={btnInk}>Suggest</button>
          </form>
          {ideas.length > 0 && (
            <ul className="mt-4 border-t border-line">
              {ideas.map((i) => (
                <li key={i.id} className="flex flex-wrap items-center gap-3 border-b border-line py-3.5">
                  <div className="min-w-0 flex-1">
                    <strong>{i.name}</strong>
                    <p className="text-sm text-ink-muted">
                      {i.votes} vote{i.votes === 1 ? "" : "s"}
                    </p>
                  </div>
                  <button type="button" onClick={() => saveIdeas(ideas.map((x) => (x.id === i.id ? { ...x, votes: x.votes + 1 } : x)))} className={btnOutline}>
                    Vote
                  </button>
                  {i.votes >= 2 && (
                    <Link href={dayPath(trip, 1)} className="font-semibold text-link">
                      Add to a day
                    </Link>
                  )}
                  <button type="button" onClick={() => saveIdeas(ideas.filter((x) => x.id !== i.id))} className="text-sm font-semibold text-danger underline">
                    Delete
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <aside className="flex min-w-0 flex-[1_1_320px] flex-col gap-5">
        <div className={card}>
          <h2 className={h2}>Who&apos;s booking what</h2>
          <ul className="mt-2">
            {bookings.map((b) => (
              <li key={b.id} className="border-b border-line py-3 last:border-0">
                <div className="flex items-center justify-between gap-2">
                  <strong className="min-w-0 truncate">{b.name}</strong>
                  {b.day && <span className={b.booked ? bookedChip : toBookChip}>{b.booked ? "Booked" : "To book"}</span>}
                </div>
                <label className="mt-1.5 flex items-center gap-2 text-sm text-ink-muted">
                  {b.day ? `${b.day.label}. ` : ""}Who
                  <select
                    value={owners[b.id] ?? ""}
                    onChange={(e) => saveOwners({ ...owners, [b.id]: e.target.value })}
                    className="rounded-sm border border-field-border bg-surface px-1.5 py-1 text-sm text-ink"
                  >
                    <option value="">Nobody yet</option>
                    <option value="each">Each person</option>
                    {people.map((p) => (
                      <option key={p.id} value={p.id}>{p.name}</option>
                    ))}
                  </select>
                </label>
              </li>
            ))}
          </ul>
        </div>
        <div className={card}>
          <h2 className={h2}>Shared costs</h2>
          <p className="mt-2 text-ink-muted">Split expenses and see who owes what.</p>
          <Link href={tripPath(trip, "budget")} className="mt-2 inline-block font-semibold text-link">
            See the budget
          </Link>
        </div>
      </aside>
    </div>
  );
}

export default function TravelersPage() {
  return (
    <TripShell
      section="travelers"
      subtitle={({ trip }) => {
        const n = getTravelers(trip).length - 1;
        return n ? `You and ${n} other${n === 1 ? "" : "s"}.` : "Just you so far.";
      }}
    >
      {({ trip }) => <Travelers trip={trip} />}
    </TripShell>
  );
}
