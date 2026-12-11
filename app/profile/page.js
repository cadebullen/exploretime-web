"use client";

import { useState } from "react";
import Link from "next/link";
import PageShell from "@/components/PageShell";
import ProfileView from "@/components/ProfileView";
import ProfileForm from "@/components/ProfileForm";
import { PlaceholderBanner } from "@/components/Placeholder";
import { useAuth } from "@/components/AuthProvider";
import { btnOutline, btnPrimary, card } from "@/lib/ui";

// Your own profile: how others see it, with an edit form.
export default function ProfilePage() {
  const { configured, loading, user, profile } = useAuth();
  const [editing, setEditing] = useState(false);

  if (!configured) {
    return (
      <PageShell width="max-w-[760px]">
        <PlaceholderBanner>Profiles need accounts. Add the Supabase keys to .env.local to switch them on.</PlaceholderBanner>
        <h1 className="font-display text-5xl font-extrabold">Your profile</h1>
      </PageShell>
    );
  }
  if (loading) return <PageShell><p className="text-ink-muted">Loading…</p></PageShell>;
  if (!user) {
    return (
      <PageShell width="max-w-[760px]">
        <h1 className="font-display text-[clamp(44px,6vw,64px)] font-extrabold leading-none">Your profile</h1>
        <p className="mt-3 text-ink-muted">Log in to set up a profile, share trips and follow other travelers.</p>
        <Link href="/login?next=/profile" className={`${btnPrimary} mt-5`}>Log in</Link>
      </PageShell>
    );
  }
  if (!profile) return <PageShell><p className="text-ink-muted">Loading your profile…</p></PageShell>;

  return (
    <PageShell>
      {(editing || !profile.username) && (
        <section className={`${card} mb-10`}>
          <h1 className="mb-1 text-2xl font-bold">{profile.username ? "Edit your profile" : "Set up your profile"}</h1>
          {!profile.username && <p className="mb-4 text-ink-muted">Pick a username so people can find your page.</p>}
          <ProfileForm onSaved={() => setEditing(false)} onCancel={profile.username ? () => setEditing(false) : null} />
        </section>
      )}
      <ProfileView
        profile={profile}
        actions={
          !editing && (
            <div className="flex flex-wrap gap-2.5">
              <button type="button" onClick={() => setEditing(true)} className={btnOutline}>Edit profile</button>
              {profile.username && <Link href={`/u/${profile.username}`} className={btnOutline}>View public page</Link>}
            </div>
          )
        }
      />
    </PageShell>
  );
}
