"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import TripShell from "@/components/TripShell";
import { PlaceholderTag } from "@/components/Placeholder";
import { addTrip, dayPath } from "@/lib/storage";
import { tripDays, shortDate } from "@/lib/tripPlan";
import { buildIcs } from "@/lib/dayExport";
import { formatClock } from "@/lib/openingHours";
import { btnInk, btnOutline, card, h1, h2 } from "@/lib/ui";

function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

// Every saved key that belongs to this trip (plans, starting points, notes,
// checklist, budget…), so the trip can be backed up or moved.
function tripKeys(trip) {
  const tag = `:${trip.id}`;
  return Object.keys(localStorage).filter((k) => k.includes(tag) && (k.endsWith(tag) || k.includes(`${tag}:`)));
}

// The design's "Import and export". Calendar, trip file and printing work
// now; importing bookings from email and view-only links need a backend.
function ImportExport({ trip }) {
  const router = useRouter();
  const fileRef = useRef(null);
  const [message, setMessage] = useState("");
  const city = trip.destination.split(",")[0];
  const slugName = city.toLowerCase().replace(/[^a-z0-9]+/g, "-");

  const exportCalendar = () => {
    const events = tripDays(trip).flatMap((d) => {
      const ics = buildIcs({ plan: d.stops, times: d.times, date: d.date, tripName: city });
      return ics.split("\r\n").filter(Boolean).slice(4, -1);
    });
    const ics = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//ExploreTime//Trip plan//EN", "CALSCALE:GREGORIAN", ...events, "END:VCALENDAR"].join("\r\n") + "\r\n";
    download(`${slugName}-trip.ics`, ics, "text/calendar");
  };

  const exportFile = () => {
    const data = Object.fromEntries(tripKeys(trip).map((k) => [k.replace(`:${trip.id}`, ""), JSON.parse(localStorage.getItem(k))]));
    download(`${slugName}-exploretime.json`, JSON.stringify({ exploretime: 1, trip, data }, null, 2), "application/json");
  };

  const importFile = async (file) => {
    try {
      const json = JSON.parse(await file.text());
      if (json.exploretime !== 1 || !json.trip?.destination) throw new Error();
      const { id: _old, ...fields } = json.trip;
      const added = addTrip(fields);
      for (const [k, v] of Object.entries(json.data ?? {})) {
        const kind = k.split(":")[0];
        localStorage.setItem(`${kind}:${added.id}${k.slice(kind.length)}`, JSON.stringify(v));
      }
      router.push(dayPath(added, 1));
    } catch {
      setMessage("That file isn't an ExploreTime trip file.");
    }
  };

  return (
    <div className="flex flex-wrap items-start gap-12">
      <section className="min-w-0 flex-[1_1_480px] space-y-6 print:hidden">
        <h1 className={h1}>Import</h1>

        <div className={card}>
          <h2 className={h2}>Open a trip file</h2>
          <p className="mt-2 text-ink-muted">
            A trip downloaded from ExploreTime, on this device or another one.
            It&apos;s added as a new trip.
          </p>
          <input ref={fileRef} type="file" accept="application/json,.json" className="sr-only" onChange={(e) => e.target.files?.[0] && importFile(e.target.files[0])} />
          <button type="button" onClick={() => fileRef.current?.click()} className={`${btnInk} mt-4`}>
            Choose a file
          </button>
          {message && <p role="alert" className="mt-2 font-semibold text-marigold-ink">{message}</p>}
        </div>

        {/* PLACEHOLDER: needs accounts and an inbox integration. */}
        <div className={`${card} border-dashed`}>
          <PlaceholderTag className="mb-3" />
          <h2 className={h2}>Import bookings</h2>
          <p className="mt-2 text-ink-muted">
            Forward confirmation emails to [TRIPS EMAIL], or connect Gmail or
            Outlook, and flights, hotels, tickets and tables are added to the
            right day.
          </p>
          <div className="mt-4 flex flex-wrap gap-2.5">
            <button type="button" disabled className={btnOutline}>Connect Gmail</button>
            <button type="button" disabled className={btnOutline}>Connect Outlook</button>
          </div>
        </div>
      </section>

      <section className="min-w-0 flex-[1_1_480px] space-y-6">
        <h2 className={`${h1} print:hidden`}>Export and share</h2>

        <div className={`${card} print:hidden`}>
          <h3 className={h2}>Add to your calendar</h3>
          <p className="mt-2 text-ink-muted">
            Each stop becomes an event with its address and links. Works with
            Google Calendar, Apple Calendar and Outlook.
          </p>
          <button type="button" onClick={exportCalendar} className={`${btnInk} mt-4`}>
            Download calendar file (.ics)
          </button>
        </div>

        <div className={`${card} print:hidden`}>
          <h3 className={h2}>Back up or move this trip</h3>
          <p className="mt-2 text-ink-muted">
            Everything for this trip in one file: the plan, starting points,
            notes, checklist, budget and travelers.
          </p>
          <button type="button" onClick={exportFile} className={`${btnInk} mt-4`}>
            Download trip file
          </button>
        </div>

        <div className={`${card} print:hidden`}>
          <h3 className={h2}>Print the itinerary</h3>
          <p className="mt-2 text-ink-muted">Every day on paper, or save it as a PDF from the print dialog.</p>
          <button type="button" onClick={() => window.print()} className={`${btnInk} mt-4`}>
            Print or save as PDF
          </button>
        </div>

        <div className={`${card} border-dashed print:hidden`}>
          <PlaceholderTag className="mb-3" />
          <h3 className={h2}>View-only link</h3>
          <p className="mt-2 text-ink-muted">
            Anyone with the link could see the day-by-day plan, without
            bookings or the budget. Needs accounts, coming later.
          </p>
        </div>

        {/* Shown only when printing */}
        <div className="hidden print:block">
          <h1 className="font-display text-5xl font-black uppercase">{city}</h1>
          {tripDays(trip).map((d) => (
            <section key={d.n} className="mt-6 break-inside-avoid">
              <h2 className="text-xl font-bold">
                {d.label}, {shortDate(d.date)}
              </h2>
              {d.stops.length ? (
                <ol className="mt-2">
                  {d.stops.map((s) => (
                    <li key={s.id} className="border-b py-1.5">
                      <strong>{d.times[s.id] ? formatClock(d.times[s.id].arrive) : ""}</strong> {s.name}
                      <span className="block text-sm">{s.address}</span>
                    </li>
                  ))}
                </ol>
              ) : (
                <p>Nothing planned.</p>
              )}
            </section>
          ))}
        </div>
      </section>
    </div>
  );
}

export default function ImportExportPage() {
  return (
    <TripShell section="plan" subtitle="Back up, print and share your plan.">
      {({ trip }) => <ImportExport trip={trip} />}
    </TripShell>
  );
}
