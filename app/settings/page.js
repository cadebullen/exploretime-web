"use client";

import { useStored } from "@/lib/useClient";
import { useEffect, useState } from "react";
import PageShell from "@/components/PageShell";
import { NOTIFY, usePrefs } from "@/lib/notifyPrefs";
import { NOTIFICATION_KINDS } from "@/lib/notifications";
import { deleteAccount } from "@/lib/account";
import { useTempUnit } from "@/lib/units";
import { useTheme, setTheme } from "@/lib/useTheme";
import { getHomeCurrency, setHomeCurrency } from "@/lib/prefs";
import { CURRENCY_CODES, currencyName } from "@/lib/countries";
import { getTrips, deleteAllTrips } from "@/lib/storage";
import { btnOutline, btnPrimary, card, h1, h2, input } from "@/lib/ui";
import Link from "next/link";
import ProfileForm from "@/components/ProfileForm";
import { useAuth } from "@/components/AuthProvider";
import { SYNC_EVENT, getSyncStatus } from "@/components/CloudSync";
import { useSignOut } from "@/lib/useSignOut";
import { timeAgo, VISIBILITY } from "@/lib/social";

// Saves any unsynced trip changes, signs out and clears this browser.
function SignOutButton() {
  const { signOut, signingOut } = useSignOut();
  return (
    <button type="button" onClick={signOut} disabled={signingOut} className={btnOutline}>
      {signingOut ? "Signing out…" : "Sign out"}
    </button>
  );
}

// Account: your profile, where your trips are saved, and signing out.
function AccountSection() {
  const { configured, user, profile } = useAuth();
  const [sync, setSync] = useStored(getSyncStatus, [], null);
  useEffect(() => {
    const on = (e) => setSync(e.detail);
    window.addEventListener(SYNC_EVENT, on);
    return () => window.removeEventListener(SYNC_EVENT, on);
  }, [setSync]);

  if (!configured) {
    return (
      <section id="account" className={`${card} scroll-mt-28`}>
        <h2 className={h2}>Account</h2>
        <p className="mt-2 text-ink-muted">Accounts switch on once the Supabase keys are in .env.local.</p>
      </section>
    );
  }
  if (!user) {
    return (
      <section id="account" className={`${card} scroll-mt-28`}>
        <h2 className={h2}>Account</h2>
        <p className="mt-2 text-ink-muted">Log in to save your trips to an account and open them on any device.</p>
        <Link href="/login?next=/settings" className={`${btnPrimary} mt-4`}>Log in</Link>
      </section>
    );
  }
  return (
    <section id="account" className={`${card} scroll-mt-28 space-y-5`}>
      <div>
        <h2 className={h2}>Account</h2>
        <p className="mt-1 text-ink-muted">Signed in as {user.email}.</p>
      </div>
      <p role="status" className="rounded-md bg-paper px-4 py-3">
        {!sync
          ? "Your trips save to your account automatically."
          : sync.state === "syncing"
            ? "Saving your trips to your account…"
            : sync.state === "error"
              ? `Your trips couldn't be saved to your account just now (${sync.error}). They're safe in this browser and will try again.`
              : `Your trips are saved to your account. Last saved ${timeAgo(new Date(sync.at).toISOString())}.`}
      </p>
      {profile && <ProfileForm />}
      <SignOutButton />
      <DeleteAccount />
    </section>
  );
}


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
  const [currency, setCurrency] = useStored(getHomeCurrency, [], "USD");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [tripCount] = useStored(() => getTrips().length, [], 0);
  const signedIn = Boolean(useAuth().user);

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
    ["legal", "Privacy policy and terms"],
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
              {signedIn
                ? `Your ${tripCount} trip${tripCount === 1 ? " is" : "s are"} saved in this browser and in your account.`
                : `Your ${tripCount} trip${tripCount === 1 ? " is" : "s are"} saved in this browser only. Download a backup before clearing your browser data.`}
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
                  <span className="font-semibold">
                    Delete every trip and plan{signedIn ? ", here and in your account" : ""}? This can&apos;t be undone.
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      // Queues each trip for deletion from the account too.
                      deleteAllTrips();
                      // Keep display prefs, and sync:* so those deletions are
                      // still queued to send after the page changes.
                      const keep = ["exploretime-theme", "tempUnit", "homeCurrency"];
                      Object.keys(localStorage)
                        .filter((k) => !keep.includes(k) && !k.startsWith("sync:"))
                        .forEach((k) => localStorage.removeItem(k));
                      window.location.assign("/trips/new");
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

          <AccountSection />

          <NotifySection />
          <PrivacySection />
          <section id="legal" className={`${card} scroll-mt-28`}>
            <h2 className={h2}>Privacy policy and terms</h2>
            <p className="mt-2 flex flex-wrap gap-x-5 gap-y-2">
              <Link href="/privacy" className="font-semibold text-link">Privacy policy</Link>
              <Link href="/terms" className="font-semibold text-link">Terms of service</Link>
            </p>
          </section>
        </div>
      </div>
    </PageShell>
  );
}

// Delete account: everything in the account, with a typed confirmation.
function DeleteAccount() {
  const { supabase } = useAuth();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const ready = typed.trim().toLowerCase() === "delete";

  const go = async (e) => {
    e.preventDefault();
    if (!ready) return;
    setBusy(true);
    setError(null);
    try {
      await deleteAccount(supabase);
      window.location.assign("/");
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  if (!open) {
    return (
      <div className="border-t border-line pt-5">
        <button type="button" onClick={() => setOpen(true)} className="font-semibold text-danger underline">
          Delete account
        </button>
      </div>
    );
  }
  return (
    <form onSubmit={go} className="space-y-3 rounded-md border-2 border-danger p-5">
      <h3 className="text-lg font-bold text-danger">Delete your account</h3>
      <p>
        This deletes your account and everything in it: your trips, plans, posts, comments, likes, ratings and who you follow.
        You&apos;ll be taken off trips others shared with you. It can&apos;t be undone.
      </p>
      <p className="text-ink-muted">Want a copy first? Use Download everything above.</p>
      <label className="flex flex-col gap-1.5 font-semibold">
        Type delete to confirm
        <input value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" className={`${input} max-w-xs font-normal`} />
      </label>
      {error && (
        <p role="alert" className="font-semibold text-danger">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-3">
        <button type="submit" disabled={!ready || busy} className="min-h-11 rounded-full bg-danger px-5 font-bold text-white disabled:opacity-50">
          {busy ? "Deleting…" : "Delete my account"}
        </button>
        <button
          type="button"
          onClick={() => {
            setOpen(false);
            setTyped("");
          }}
          className={btnOutline}
        >
          Cancel
        </button>
      </div>
    </form>
  );
}

function Toggle({ checked, onChange, title, help, disabled = false }) {
  return (
    <label className={`flex min-h-11 cursor-pointer items-start gap-3 py-3 ${disabled ? "opacity-50" : ""}`}>
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} className="mt-0.5 h-5 w-5 accent-[var(--lagoon)]" />
      <span>
        <strong className="block">{title}</strong>
        {help && <span className="text-sm text-ink-muted">{help}</span>}
      </span>
    </label>
  );
}

function NotifySection() {
  const { supabase, user } = useAuth();
  const [prefs, change] = usePrefs(supabase, user);
  const [error, setError] = useState(null);
  const save = (c) => change(c).then(() => setError(null), () => setError("Couldn't save that to your account. Try again."));
  const kinds = user ? NOTIFY : NOTIFY.filter(([k]) => ["tripSoon", "toBook", "rateTrip"].includes(k));

  return (
    <section id="notif" className={`${card} scroll-mt-28`}>
      <h2 className={h2}>Notifications</h2>
      {!prefs ? (
        <p className="mt-2 text-ink-muted">Loading…</p>
      ) : (
        <>
          <h3 className="mt-4 font-bold">On your Notifications page</h3>
          <ul className="mt-1">
            {kinds.map(([key, title, help]) => (
              <li key={key} className="border-t border-line">
                <Toggle checked={prefs.page[key]} title={title} help={help} onChange={(v) => save({ page: { ...prefs.page, [key]: v } })} />
              </li>
            ))}
          </ul>

          {user && prefs.email && (
            <>
              <h3 className="mt-6 font-bold">By email</h3>
              <p className="text-sm text-ink-muted">
                To {user.email}. One email per notification you haven&apos;t already seen in the app.
              </p>
              <ul className="mt-1">
                <li className="border-t border-line">
                  <Toggle checked={prefs.email.enabled} title="Send me emails" onChange={(v) => save({ email: { enabled: v } })} />
                </li>
                {NOTIFICATION_KINDS.map(([kind, title]) => (
                  <li key={kind} className="border-t border-line pl-8">
                    <Toggle checked={Boolean(prefs.email[kind])} disabled={!prefs.email.enabled} title={title} onChange={(v) => save({ email: { [kind]: v } })} />
                  </li>
                ))}
              </ul>
            </>
          )}
          {!user && <p className="mt-3 text-sm text-ink-muted">Saved in this browser. Log in to get notifications from other travelers, in the app or by email.</p>}
          {error && (
            <p role="alert" className="mt-2 font-semibold text-danger">
              {error}
            </p>
          )}
        </>
      )}
    </section>
  );
}

function PrivacySection() {
  const { supabase, user } = useAuth();
  const [prefs, change] = usePrefs(supabase, user);
  const vis = prefs?.defaultVisibility ?? "private";
  return (
    <section id="privacy" className={`${card} scroll-mt-28`}>
      <h2 className={h2}>Privacy</h2>
      <fieldset className="mt-2">
        <legend className="font-semibold">New trips start as</legend>
        <div className="mt-2 space-y-2">
          {VISIBILITY.map(([value, text]) => (
            <label key={value} className={`flex min-h-11 cursor-pointer items-center gap-3 rounded-md border px-4 py-2.5 ${vis === value ? "border-marigold bg-marigold-tint" : "border-line"}`}>
              <input
                type="radio"
                name="default-vis"
                value={value}
                checked={vis === value}
                onChange={() => change({ defaultVisibility: value }).catch(() => {})}
                className="h-5 w-5 accent-[var(--lagoon)]"
              />
              <span className="font-semibold">{text}</span>
            </label>
          ))}
        </div>
        <p className="mt-2 text-sm text-ink-muted">
          {user ? "Saved to your account. " : "Saved in this browser. "}You can change any trip later with Share. Shared trips show the plan, never your budget, bookings or notes.
        </p>
      </fieldset>
    </section>
  );
}
