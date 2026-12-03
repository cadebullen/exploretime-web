"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import TempToggle from "@/components/TempToggle";

export default function Navbar() {
  const router = useRouter();

  const handleNewTrip = () => {
    router.push("/onboarding");
  };

  return (
    <nav className="sticky top-0 z-50 border-b border-white/10 bg-black/80 backdrop-blur-md">
      <div className="max-w-[1600px] mx-auto px-6 lg:px-10 2xl:px-16 h-16 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <Link href="/onboarding" className="flex items-center gap-2.5">
            <span className="text-xl">🌍</span>
            <span className="text-base font-bold tracking-tight text-white">
              ExploreTime
            </span>
          </Link>
          <Link
            href="/home"
            className="text-sm font-medium text-white/80 hover:text-white transition-colors"
          >
            Home
          </Link>
        </div>
        <div className="flex items-center gap-3">
          <button
            onClick={handleNewTrip}
            className="flex items-center gap-2 text-sm font-semibold px-4 py-2 rounded-lg border border-white/20 text-white/80 hover:text-white hover:bg-white/10 transition-all"
          >
            <span className="text-base leading-none">+</span>
            New Trip
          </button>

          <TempToggle />
        </div>
      </div>
    </nav>
  );
}
