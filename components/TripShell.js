"use client";

import { useEffect, useState } from "react";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import TripTabs from "@/components/TripTabs";
import { LoadingTripPage } from "@/components/States";
import { useTripPage } from "@/lib/useTripPage";
import { TRIP_DATA_EVENT } from "@/lib/storage";

// Layout for a trip section page (route, checklist, budget…): the lagoon band
// with the trip's sections, the city name and a line about the trip, then the
// page. children may be a function of { trip, days }.
export default function TripShell({ section, subtitle, children }) {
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
        {typeof children === "function" ? children(data) : children}
      </main>
      <Footer />
    </div>
  );
}
