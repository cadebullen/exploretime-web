"use client";

import { useEffect, useState } from "react";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import TripTabs from "@/components/TripTabs";
import { LoadingTripPage } from "@/components/States";
import { useTripPage } from "@/lib/useTripPage";
import { TRIP_DATA_EVENT } from "@/lib/storage";
import { roleOf, canEdit } from "@/lib/tripSharing";

// Layout for a trip section page (route, checklist, budget…): the lagoon band
// with the trip's sections, the city name and a line about the trip, then the
// page. children may be a function of { trip, days }.
//
// On a trip shared with you as a viewer or suggester, the page's controls
// are switched off (gate={false} lets a page handle roles itself).
export default function TripShell({ section, subtitle, children, gate = true }) {
  const data = useTripPage();
  const [, setVersion] = useState(0);
  useEffect(() => {
    const bump = () => setVersion((v) => v + 1);
    window.addEventListener(TRIP_DATA_EVENT, bump);
    return () => window.removeEventListener(TRIP_DATA_EVENT, bump);
  }, []);
  if (!data) {
    return (
      <div className="flex min-h-screen flex-col bg-paper font-sans text-ink">
        <Navbar />
        <LoadingTripPage />
      </div>
    );
  }
  const { trip, days } = data;
  const city = trip.destination.split(",")[0];
  const sub = typeof subtitle === "function" ? subtitle(data) : subtitle;

  return (
    <div className="flex min-h-screen flex-col bg-paper font-sans text-ink">
      <Navbar />
      <section className="bg-lagoon text-[#F1F4F2]">
        <div className="mx-auto max-w-[1280px] min-[1800px]:max-w-[1600px] px-4 sm:px-8 pb-7">
          <TripTabs trip={trip} current={section} />
          <div className="mt-6 flex flex-wrap items-end gap-x-6 gap-y-3">
            <p className="font-display text-[clamp(56px,8vw,88px)] font-black uppercase leading-[0.8]">{city}</p>
            {sub && <p className="mb-1 text-lg">{sub}</p>}
          </div>
        </div>
      </section>
      <main className="mx-auto w-full max-w-[1280px] min-[1800px]:max-w-[1600px] px-4 sm:px-8 pb-20 pt-9">
        {gate && !canEdit(trip) ? (
          <>
            <ReadOnlyNote trip={trip} />
            <fieldset disabled className="m-0 min-w-0 border-0 p-0">
              {typeof children === "function" ? children(data) : children}
            </fieldset>
          </>
        ) : typeof children === "function" ? (
          children(data)
        ) : (
          children
        )}
      </main>
      <Footer />
    </div>
  );
}

// For viewers and suggesters: why the controls are off.
export function ReadOnlyNote({ trip }) {
  const suggester = roleOf(trip) === "suggester";
  return (
    <p className="mb-6 rounded-md bg-lagoon-tint px-4 py-3 text-lagoon-deep">
      {suggester
        ? "You can suggest changes to this trip from the day-by-day plan. The organizer and editors decide which ones go in."
        : "You can view this trip. Changes from the organizer show up here as they happen."}
    </p>
  );
}
