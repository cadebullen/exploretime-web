"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { supabaseConfigured } from "@/lib/supabase/config";

// Who's signed in, for client components. Wraps every page (app/layout.js).
//   const { configured, loading, user, profile, supabase, refreshProfile } = useAuth();
// configured is false when Supabase isn't set up: then everyone is a guest
// and the app keeps everything in this browser, as before.
//
// Speed: the Supabase library (~45 KB compressed) loads right after the page
// is interactive instead of before it, so `supabase` is null for a moment
// (with loading true) even when configured. Code that needs it should wait
// for it, as effects depending on [supabase] already do. Who's signed in
// comes from the session stored in this browser, without a network round
// trip; the database still checks every request.
const AuthContext = createContext({
  configured: false,
  loading: false,
  user: null,
  profile: null,
  supabase: null,
  refreshProfile: async () => {},
});

export function useAuth() {
  return useContext(AuthContext);
}

// The Supabase client, loaded once per tab (also used by lib/useSignOut.js).
let clientPromise = null;
export function loadSupabase() {
  if (!supabaseConfigured) return Promise.resolve(null);
  clientPromise ??= import("@/lib/supabase/client").then((m) => m.getSupabaseBrowser());
  return clientPromise;
}

export default function AuthProvider({ children }) {
  const [supabase, setSupabase] = useState(null);
  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(supabaseConfigured);

  useEffect(() => {
    let active = true;
    loadSupabase().then((client) => active && setSupabase(client));
    return () => {
      active = false;
    };
  }, []);

  const loadProfile = useCallback(
    async (u) => {
      if (!supabase || !u) {
        setProfile(null);
        return;
      }
      const { data } = await supabase.from("profiles").select("*").eq("id", u.id).maybeSingle();
      setProfile(data ?? null);
    },
    [supabase],
  );

  useEffect(() => {
    if (!supabase) return;
    let active = true;
    // Fires INITIAL_SESSION straight away from the session in this browser
    // (no network), then again on sign-in, sign-out and token refresh.
    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      const u = session?.user ?? null;
      setUser((prev) => (prev?.id === u?.id ? prev : u));
      if (event === "INITIAL_SESSION") {
        loadProfile(u).finally(() => active && setLoading(false));
      } else if (event !== "TOKEN_REFRESHED") {
        loadProfile(u);
      }
    });
    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, [supabase, loadProfile]);

  const value = useMemo(
    () => ({
      configured: supabaseConfigured,
      loading,
      user,
      profile,
      supabase,
      refreshProfile: () => loadProfile(user),
    }),
    [supabase, loading, user, profile, loadProfile],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
