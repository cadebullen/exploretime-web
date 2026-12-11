"use client";

import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import { getSupabaseBrowser } from "@/lib/supabase/client";
import { signOutAndClear } from "@/lib/sync";

// For a "Sign out" button:
//   const { signOut, signingOut } = useSignOut();
//   <button onClick={signOut} disabled={signingOut}>Sign out</button>
// Saves any unsynced trip changes first, then signs out and removes the
// trips from this browser. If changes couldn't be saved (offline), asks
// before signing out anyway.
export function useSignOut() {
  const router = useRouter();
  const [signingOut, setSigningOut] = useState(false);

  const signOut = useCallback(async () => {
    const supabase = getSupabaseBrowser();
    if (!supabase) return;
    setSigningOut(true);
    try {
      let result = await signOutAndClear(supabase);
      if (!result.ok && result.unsaved) {
        const lose = window.confirm(
          "Some trip changes haven't been saved to your account yet (are you offline?). Sign out anyway and lose them?",
        );
        if (!lose) return;
        result = await signOutAndClear(supabase, { force: true });
      }
      try {
        sessionStorage.removeItem("sync:reloaded");
      } catch {}
      router.push("/");
      router.refresh();
    } finally {
      setSigningOut(false);
    }
  }, [router]);

  return { signOut, signingOut };
}
