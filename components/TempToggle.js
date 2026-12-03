"use client";

import { useTempUnit } from "@/lib/units";

// °F | °C switch used in the navbar.
export default function TempToggle() {
  const [unit, setUnit] = useTempUnit();
  return (
    <div
      role="group"
      aria-label="Temperature unit"
      className="flex rounded-lg border border-white/20 p-0.5 text-xs font-semibold"
    >
      {["F", "C"].map((u) => (
        <button
          key={u}
          type="button"
          onClick={() => setUnit(u)}
          aria-pressed={unit === u}
          className={`rounded-md px-2 py-1 transition-colors ${
            unit === u ? "bg-white/15 text-white" : "text-white/50 hover:text-white"
          }`}
        >
          °{u}
        </button>
      ))}
    </div>
  );
}
