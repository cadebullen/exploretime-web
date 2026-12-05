"use client";

import { useEffect, useState } from "react";
import PageShell from "@/components/PageShell";
import { PlaceholderTag } from "@/components/Placeholder";
import { useTempUnit } from "@/lib/units";
import { useTheme, setTheme } from "@/lib/useTheme";
import { getHomeCurrency, setHomeCurrency } from "@/lib/prefs";
import { CURRENCY_CODES, currencyName } from "@/lib/countries";
import { getTrips } from "@/lib/storage";
import { btnOutline, card, h1, h2, input } from "@/lib/ui";

function Segmented({ label, options, value, onChange }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line py-3.5 last:border-0">
      <span className="font-semibold">{label}</span>
      <div role="radiogroup" aria-label={label} className="flex rounded-full border border-line bg-paper p-1">
        {options.map(([v, text]) => (
          <button
            key={v}
            type="button"
            role="radio"
            aria-checked={value === v}
            onClick={() => onChange(v)}
            className={`min-h-10 rounded-full px-4 font-semibold ${value === v ? "bg-ink-surface text-[#F1F4F2]" : "text-ink"}`}
          >
            {text}
          </button>
        ))}
      </div>
    </div>
  );
}

// The design's settings. Units, theme, home currency and your saved data
// work now; account, notifications and privacy need accounts.
export default function SettingsPage() {
  const [unit, setUnit] = useTempUnit();
  const theme = useTheme();
  const [currency, setCurrency] = useState("USD");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [tripCount, setTripCount] = useState(0);

  useEffect(() => {
    setCurrency(getHomeCurrency());
    setTripCount(getTrips().length);
  }, []);

  const exportAll = () => {
    const data = Object.fromEntries(Object.keys(localStorage).map((k) => [k, localStorage.getItem(k)]));
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "exploretime-backup.json";
    a.click();
    URL.revokeObjectURL(url);
  };

  const sections = [
    ["prefs", "Units and display"],
    ["data", "Your data"],
    ["account", "Account"],
    ["notif", "Notifications"],
    ["privacy", "Privacy"],
  ];

  return (
    <PageShell>
      <div className="flex flex-wrap items-start gap-12">
        <nav aria-label="Settings sections" className="flex flex-[1_1_220px] flex-col gap-1 lg:sticky lg:top-28">
          <h1 className={`${h1} mb-4`}>Settings</h1>
          {sections.map(([id, text]) => (
            <a key={id} href={`#${id}`} className="rounded-sm px-3 py-2.5 font-semibold text-ink no-underline hover:bg-surface">
              {text}
            </a>
          ))}
        </nav>

        <div className="min-w-0 flex-[999_1_560px] space-y-8">
          <section id="prefs" className={`${card} scroll-mt-28`}>
            <h2 className={h2}>Units and display</h2>
            <div className="mt-2">
              <Segmented label="Temperature" options={[["F", "°F"], ["C", "°C"]]} value={unit} onChange={setUnit} />
              <Segmented label="Theme" options={[["light", "Light"], ["dark", "Dark"]]} value={theme} onChange={setTheme} />
              <div className="flex flex-wrap items-center justify-between gap-3 py-3.5">
                <label htmlFor="hcur" className="font-semibold">
                  Home currency
                </label>
                <select
                  id="hcur"
                  value={currency}
                  onChange={(e) => {
                    setCurrency(e.target.value);
                    setHomeCurrency(e.target.value);
                  }}
                  className={`${input} w-auto`}
                >
                  {CURRENCY_CODES.map((c) => (
                    <option key={c} value={c}>
                      {c}, {currencyName(c)}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <p className="mt-2 text-sm text-ink-muted">
              The currency converter and budget start from your home currency.
            </p>
          </section>

          <section id="data" className={`${card} scroll-mt-28`}>
            <h2 className={h2}>Your data</h2>
            <p className="mt-2 text-ink-muted">
              Your {tripCount} trip{tripCount === 1 ? " is" : "s are"} saved in this browser only. Download a backup
              before clearing your browser data.
            </p>
            <div className="mt-4 flex flex-wrap gap-2.5">
              <button type="button" onClick={exportAll} className={btnOutline}>
                Download everything
              </button>
              {!confirmDelete ? (
                <button type="button" onClick={() => setConfirmDelete(true)} className="min-h-11 rounded-full border border-danger px-5 font-bold text-danger">
                  Delete all trips
                </button>
              ) : (
                <span className="flex flex-wrap items-center gap-2.5" role="alert">
                  <span className="font-semibold">Delete every trip and plan? This can&apos;t be undone.</span>
                  <button
                    type="button"
                    onClick={() => {
                      const keep = ["exploretime-theme", "tempUnit", "homeCurrency"];
                      Object.keys(localStorage).filter((k) => !keep.includes(k)).forEach((k) => localStorage.removeItem(k));
                      window.location.assign("/onboarding");
                    }}
                    className="min-h-11 rounded-full bg-danger px-5 font-bold text-white"
                  >
                    Delete everything
                  </button>
                  <button type="button" onClick={() => setConfirmDelete(false)} className="font-semibold text-link underline">
                    Cancel
                  </button>
                </span>
              )}
            </div>
          </section>

          {/* PLACEHOLDER: account, notifications and privacy need accounts. */}
          <section id="account" className={`${card} scroll-mt-28 border-dashed`}>
            <PlaceholderTag className="mb-3" />
            <h2 className={h2}>Account</h2>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              {["Name", "Email", "Home city"].map((f) => (
                <label key={f} className="flex flex-col gap-1.5 text-sm font-semibold">
                  {f}
                  <input disabled placeholder={`[${f.toUpperCase()}]`} className={`${input} opacity-60`} />
                </label>
              ))}
            </div>
          </section>

          <section id="notif" className={`${card} scroll-mt-28 border-dashed`}>
            <PlaceholderTag className="mb-3" />
            <h2 className={h2}>Notifications</h2>
            <table className="mt-3 w-full text-left">
              <thead>
                <tr className="text-sm text-ink-muted">
                  <th className="py-2 font-semibold">Tell me about</th>
                  <th className="py-2 font-semibold">Push</th>
                  <th className="py-2 font-semibold">Email</th>
                </tr>
              </thead>
              <tbody>
                {["Trip reminders", "Booking changes", "Weather changes", "New followers", "Replies and ratings"].map((n) => (
                  <tr key={n} className="border-t border-line">
                    <th className="py-2.5 font-normal">{n}</th>
                    <td><input type="checkbox" disabled aria-label={`${n} by push`} className="h-5 w-5" /></td>
                    <td><input type="checkbox" disabled aria-label={`${n} by email`} className="h-5 w-5" /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          <section id="privacy" className={`${card} scroll-mt-28 border-dashed`}>
            <PlaceholderTag className="mb-3" />
            <h2 className={h2}>Privacy</h2>
            {[
              ["Public profile", "Others can see your profile, posted trips and ratings."],
              ["Show my ratings on place pages", "Your name appears next to ratings you give."],
            ].map(([t, d]) => (
              <label key={t} className="mt-3 flex items-start gap-3 text-ink-muted">
                <input type="checkbox" disabled className="mt-1 h-5 w-5" />
                <span>
                  <strong className="block text-ink">{t}</strong>
                  {d}
                </span>
              </label>
            ))}
          </section>
        </div>
      </div>
    </PageShell>
  );
}
