"use client";

import { useEffect } from "react";
import { useAuth } from "@/components/AuthProvider";
import { startSync } from "@/lib/sync";
import { claimGuestShares } from "@/lib/shareLinks";

export const SYNC_EVENT = "exploretime:sync"; // detail: { state, at, error, added, refreshed }
const STATUS_KEY = "cloudSyncStatus";

export function getSyncStatus() {
  try {
    return JSON.parse(sessionStorage.getItem(STATUS_KEY) ?? "null");
  } catch {
    return null;
  }
}

function announce(detail) {
  try {
    sessionStorage.setItem(STATUS_KEY, JSON.stringify(detail));
  } catch {}
  window.dispatchEvent(new CustomEvent(SYNC_EVENT, { detail }));
}

// Runs in the background on every page (mounted in app/layout.js). While
// someone is signed in, lib/sync.js keeps this browser's trips in step with
// their account: on sign-in, shortly after each change, when the tab comes
// back into focus and when the connection returns. Renders nothing.
//
// Pages follow along with SYNC_EVENT: "synced" with added/refreshed means
// trips from another device just arrived (the home page reloads its list).
export default function CloudSync() {
  const { supabase } = useAuth();

  useEffect(() => {
    if (!supabase) return; // Supabase not configured: browser-only mode
    return startSync(supabase, {
      onStatus: ({ state, error, changed, added }) => {
        // Guest links made before signing in become live links.
        if (state === "synced") claimGuestShares();
        announce({
          state,
          at: Date.now(),
          ...(error ? { error } : {}),
          ...(state === "synced" ? { added: added ?? 0, refreshed: changed && !added ? 1 : 0 } : {}),
        });
      },
    });
  }, [supabase]);

  return null;
}
