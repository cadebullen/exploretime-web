"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { getSupabaseBrowser } from "@/lib/supabase/client";
import { supabaseConfigured } from "@/lib/supabase/config";

// Who's signed in, for client components. Wraps every page (app/layout.js).
//   const { configured, loading, user, profile, supabase, refreshProfile } = useAuth();
// configured is false when Supabase isn't set up: then everyone is a guest
// and the app keeps everything in this browser, as before.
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

export default function AuthProvider({ children }) {
  const supabase = supabaseConfigured ? getSupabaseBrowser() : null;
  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(Boolean(supabase));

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
    supabase.auth.getUser().then(({ data }) => {
      if (!active) return;
      setUser(data.user ?? null);
      loadProfile(data.user ?? null).finally(() => active && setLoading(false));
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      const u = session?.user ?? null;
      setUser(u);
      loadProfile(u);
    });
    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, [supabase, loadProfile]);

  const value = useMemo(
    () => ({
      configured: Boolean(supabase),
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
