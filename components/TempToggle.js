"use client";

import { useTempUnit } from "@/lib/units";

// °F | °C switch in the header.
export default function TempToggle() {
  const [unit, setUnit] = useTempUnit();
  return (
    <div
      role="group"
      aria-label="Temperature unit"
      className="flex h-11 items-center rounded-full border border-[#3A4D6B] p-1 text-sm font-semibold"
    >
      {["F", "C"].map((u) => (
        <button
          key={u}
          type="button"
          onClick={() => setUnit(u)}
          aria-pressed={unit === u}
          className={`h-9 rounded-full px-3 transition-colors ${
            unit === u
              ? "bg-[#F0B429] text-[#132238]"
              : "text-[#C7D2DD] hover:text-[#F1F4F2]"
          }`}
        >
          °{u}
        </button>
      ))}
    </div>
  );
}
