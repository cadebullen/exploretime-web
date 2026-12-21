"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { canEdit } from "@/lib/tripSharing";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import TripStyleWizard from "@/components/TripStyleWizard";
import { dayPath, getTripActivityProfile, saveTripActivityProfile } from "@/lib/storage";
import { useTripPage, tripDateRange } from "@/lib/useTripPage";

// The design's "Set up your trip" screen: shown right after a trip is added,
// asks the four trip style questions, then opens Day 1.
export default function TripSetupPage() {
  const router = useRouter();
  const data = useTripPage();
  // Trip style is the organizer's call: people it's shared with go to the plan.
  const readOnly = data && !canEdit(data.trip);
  useEffect(() => {
    if (readOnly) router.replace(dayPath(data.trip, 1));
  }, [readOnly]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!data || readOnly) return null;
  const { trip, days } = data;
  const city = trip.destination.split(",")[0];
  const open = () => router.push(dayPath(trip, 1));

  return (
    <div className="flex min-h-screen flex-col bg-paper font-sans text-ink">
      <Navbar />
      <section className="bg-lagoon text-[#F1F4F2]">
        <div className="mx-auto max-w-[1280px] min-[1800px]:max-w-[1600px] px-4 sm:px-8 pb-7 pt-8">
          <p role="status" className="flex items-center gap-2 font-semibold text-on-lagoon-muted">
            <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12l5 5L20 7" /></svg>
            Trip added. {tripDateRange(days)}.
          </p>
          <p className="mt-3 font-display text-[clamp(56px,8vw,88px)] font-black uppercase leading-[0.8]">{city}</p>
        </div>
      </section>
      <main className="mx-auto w-full max-w-[760px] px-4 sm:px-8 pb-20 pt-10">
        <TripStyleWizard
          initial={getTripActivityProfile(trip)}
          onSave={(profile) => {
            saveTripActivityProfile(trip, profile);
            open();
          }}
          onSkip={open}
        />
      </main>
      <Footer />
    </div>
  );
}
