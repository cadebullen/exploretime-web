"use client";

import { useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import { INTEREST_OPTIONS } from "@/lib/tripStyle";
import { updateProfile, USERNAME_RE } from "@/lib/social";
import { btnPrimary, chip, input, label } from "@/lib/ui";

// Edit your own profile. Used on /profile and in Settings.
export default function ProfileForm({ onSaved, onCancel = null }) {
  const { supabase, user, profile, refreshProfile } = useAuth();
  const [form, setForm] = useState({
    username: profile?.username ?? "",
    display_name: profile?.display_name ?? "",
    home_city: profile?.home_city ?? "",
    bio: profile?.bio ?? "",
    interests: profile?.interests ?? [],
  });
  const [status, setStatus] = useState(null); // { error } | { saved: true }
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const badUsername = form.username && !USERNAME_RE.test(form.username);

  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    setStatus(null);
    const { error } = await updateProfile(supabase, user.id, form);
    setBusy(false);
    if (error) return setStatus({ error });
    await refreshProfile();
    setStatus({ saved: true });
    onSaved?.();
  };

  return (
    <form onSubmit={save} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="pf-name" className={label}>Name</label>
          <input id="pf-name" value={form.display_name} onChange={set("display_name")} maxLength={80} className={input} />
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="pf-user" className={label}>Username</label>
          <input id="pf-user" value={form.username} onChange={set("username")} maxLength={30} placeholder="letters, numbers, _" aria-describedby="pf-user-help" className={input} />
          <span id="pf-user-help" className={`text-sm ${badUsername ? "font-semibold text-marigold-ink" : "text-ink-muted"}`}>
            {badUsername ? "3 to 30 letters, numbers or underscores." : form.username ? `Your page: /u/${form.username}` : "Needed for your public page."}
          </span>
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="pf-city" className={label}>Home city</label>
          <input id="pf-city" value={form.home_city} onChange={set("home_city")} maxLength={120} className={input} />
        </div>
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="pf-bio" className={label}>About you</label>
        <textarea id="pf-bio" rows={3} value={form.bio} onChange={set("bio")} maxLength={500} className={input} />
        <span className="text-right text-sm text-ink-muted">{form.bio.length} of 500</span>
      </div>
      <fieldset>
        <legend className={label}>What you like doing on trips</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {INTEREST_OPTIONS.map((i) => {
            const on = form.interests.includes(i.id);
            return (
              <button
                key={i.id}
                type="button"
                aria-pressed={on}
                onClick={() => setForm({ ...form, interests: on ? form.interests.filter((x) => x !== i.id) : [...form.interests, i.id] })}
                className={chip(on)}
              >
                {i.label}
              </button>
            );
          })}
        </div>
      </fieldset>
      {status?.error && <p role="alert" className="font-semibold text-danger">{status.error}</p>}
      {status?.saved && <p role="status" className="font-semibold text-lagoon-deep">Saved.</p>}
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={busy || badUsername} className={btnPrimary}>
          {busy ? "Saving…" : "Save profile"}
        </button>
        {onCancel && (
          <button type="button" onClick={onCancel} className="min-h-11 font-semibold text-link underline">
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}
