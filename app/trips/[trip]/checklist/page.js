"use client";

import { useStored } from "@/lib/useClient";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import TripShell from "@/components/TripShell";
import { countryFor, currencyName } from "@/lib/countries";
import { getTripData, saveTripData, dayPath } from "@/lib/storage";
import { tripTiming } from "@/lib/useTripPage";
import { allStops } from "@/lib/tripPlan";
import { btnInk, card, h1, h2, input } from "@/lib/ui";

// The design's checklist: documents, bookings, money and phone, packing.
// Items come from the trip (country, planned stops); you can add your own.
// Ticks and your own items are saved per trip.
function buildGroups(trip) {
  const country = countryFor(trip.destination);
  const where = country?.name ?? trip.destination.split(",").pop().trim();
  const stops = allStops(trip);
  const toBook = stops.filter(({ stop }) => stop.reservable && !stop.booked);

  return [
    {
      name: "Documents",
      note: "Rules change. Check official sources before you go.",
      items: [
        ["passport", "Passport valid long enough", "Many countries ask for several months left after you leave."],
        ["entry", `Check entry requirements for ${where}`, "Visas, travel authorizations and vaccinations, from your government's travel site."],
        ["insurance", "Travel insurance", "Medical cover and cancellations."],
        ["license", "Driver's license", "Only if you rent a car; some places ask for an international permit."],
      ],
    },
    {
      name: "Bookings",
      note: "",
      items: [
        ["flights", "Flights booked", "Or trains, buses or a car to get there."],
        ["stay", "Somewhere to stay booked", "Add it as the starting point on each day to plan routes from it."],
        ...toBook.map(({ day, stop }) => [
          `book:${stop.id}`,
          `Book ${stop.name} for ${day.label}`,
          "Takes reservations. Mark it as booked on the day's plan too.",
          dayPath(trip, day.n),
        ]),
      ],
    },
    {
      name: "Money and phone",
      note: "",
      items: [
        ["card", "Card with no foreign transaction fees", "Tell your bank you're traveling if it asks."],
        ["cash", country ? `A little cash in ${currencyName(country.currency).toLowerCase()}s` : "A little local cash", "For small cafés, markets and tips."],
        ["data", `Phone plan or eSIM for ${where}`, "Check roaming costs before you land."],
      ],
    },
    {
      name: "Packing",
      note: "",
      items: [
        ["adapter", country ? `Plug adapter, type ${country.plugs}` : "Plug adapter", country?.voltage ?? "Check the voltage for your chargers."],
        ["shoes", "Comfortable walking shoes", `${stops.length} stop${stops.length === 1 ? "" : "s"} planned so far.`],
        ["meds", "Any medicines you take", "In your carry-on, with prescriptions."],
        ["bag", "A bag that zips shut", "For busy streets and public transport."],
      ],
    },
  ];
}

function Checklist({ trip }) {
  const [state, setState] = useStored(() => getTripData(trip, "checklist", { done: {}, custom: [] }), [trip], null);
  const [text, setText] = useState("");
  const groups = useMemo(() => buildGroups(trip), [trip]);
  if (!state) return null;

  const save = (next) => {
    setState(next);
    saveTripData(trip, "checklist", next);
  };
  const all = [
    ...groups,
    ...(state.custom.length ? [{ name: "Your own", note: "", items: state.custom.map((c) => [c.id, c.title, "", null, true]) }] : []),
  ];
  const total = all.reduce((n, g) => n + g.items.length, 0);
  const done = all.reduce((n, g) => n + g.items.filter(([id]) => state.done[id]).length, 0);

  return (
    <div className="flex flex-wrap items-start gap-12">
      <div className="min-w-0 flex-[999_1_560px]">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <h1 className={h1}>Checklist</h1>
          <span className="font-semibold">
            {done} of {total} done
          </span>
        </div>
        <div className="mt-4 h-2 overflow-hidden rounded-full bg-line" aria-hidden="true">
          <div className="h-full bg-lagoon" style={{ width: `${total ? Math.round((done / total) * 100) : 0}%` }} />
        </div>

        {all.map((g) => (
          <section key={g.name} className="mt-7">
            <h2 className="text-xl font-bold">{g.name}</h2>
            {g.note && <p className="mt-1 text-sm text-ink-muted">{g.note}</p>}
            <ul className="mt-2.5 border-t border-field-border">
              {g.items.map(([id, title, detail, href, custom]) => {
                const on = !!state.done[id];
                return (
                  <li key={id} className="flex items-start gap-3 border-b border-field-border">
                    <label className="flex flex-1 cursor-pointer items-start gap-3 py-3">
                      <input
                        type="checkbox"
                        checked={on}
                        onChange={() => save({ ...state, done: { ...state.done, [id]: !on } })}
                        className="mt-0.5 h-[22px] w-[22px] shrink-0 accent-[var(--lagoon)]"
                      />
                      <span className={on ? "text-ink-muted line-through" : ""}>
                        <strong>{title}</strong>
                        {detail && <span className="block text-sm text-ink-muted">{detail}</span>}
                      </span>
                    </label>
                    {href && (
                      <Link href={href} className="py-3 font-semibold text-link">
                        Open the day
                      </Link>
                    )}
                    {custom && (
                      <button
                        type="button"
                        onClick={() =>
                          save({ ...state, custom: state.custom.filter((c) => c.id !== id) })
                        }
                        className="py-3 text-sm font-semibold text-danger underline"
                      >
                        Delete
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>

      <aside className="flex min-w-0 flex-[1_1_300px] flex-col gap-5">
        <div className={card}>
          <h2 className={h2}>Why this list</h2>
          <p className="mt-2 leading-relaxed text-ink-muted">
            Made from your destination and your plan: plug types and currency
            for the country, and a reminder for each planned stop that takes
            reservations. It updates as your plan changes.
          </p>
        </div>
        <form
          className={card}
          onSubmit={(e) => {
            e.preventDefault();
            const title = text.trim();
            if (!title) return;
            save({ ...state, custom: [...state.custom, { id: `custom:${Date.now()}`, title }] });
            setText("");
          }}
        >
          <h2 className={h2}>Add your own</h2>
          <div className="mt-3 flex gap-2">
            <input
              aria-label="New checklist item"
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="e.g. Book the airport taxi"
              className={input}
            />
            <button type="submit" className={btnInk}>
              Add
            </button>
          </div>
        </form>
      </aside>
    </div>
  );
}

export default function ChecklistPage() {
  return (
    <TripShell section="checklist" subtitle={({ trip, days }) => `Before you go. ${tripTiming(trip, days)}.`}>
      {({ trip }) => <Checklist trip={trip} />}
    </TripShell>
  );
}
