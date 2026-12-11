"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import PageShell from "@/components/PageShell";
import ProfileView from "@/components/ProfileView";
import { useAuth } from "@/components/AuthProvider";
import { getProfile } from "@/lib/social";
import { btnPrimary } from "@/lib/ui";

// A traveler's public page: /u/<username>.
export default function PublicProfilePage() {
  const { username } = useParams();
  const { supabase, configured } = useAuth();
  const [profile, setProfile] = useState(undefined);

  useEffect(() => {
    if (!supabase) return;
    getProfile(supabase, { username: decodeURIComponent(username) })
      .then((p) => setProfile(p ?? null))
      .catch(() => setProfile(null));
  }, [supabase, username]);

  if (!configured || profile === null) {
    return (
      <PageShell width="max-w-[760px]">
        <h1 className="font-display text-5xl font-extrabold">No traveler called @{decodeURIComponent(username)}</h1>
        <p className="mt-3 text-ink-muted">Check the spelling, or find people in Community.</p>
        <Link href="/community" className={`${btnPrimary} mt-5`}>Go to Community</Link>
      </PageShell>
    );
  }
  return <PageShell>{profile ? <ProfileView profile={profile} /> : <p className="text-ink-muted">Loading…</p>}</PageShell>;
}
