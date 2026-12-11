"use client";

import { useEffect, useRef } from "react";
import { useAuth } from "@/components/AuthProvider";
import { LOCAL_CHANGE_EVENT } from "@/lib/storage";
import { syncNow } from "@/lib/cloudSync";

export const SYNC_EVENT = "exploretime:sync"; // detail: { state, at, error, added, refreshed, pushed }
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

// Runs in the background on every page while someone is signed in: syncs
// on sign-in, a few seconds after each change, when the tab comes back into
// focus or the connection returns, and every few minutes. Renders nothing.
export default function CloudSync() {
  const { user, supabase } = useAuth();
  const running = useRef(false);
  const again = useRef(false);
  const timer = useRef(null);

  useEffect(() => {
    if (!user || !supabase) return;

    const run = async () => {
      if (running.current) {
        again.current = true;
        return;
      }
      running.current = true;
      announce({ state: "syncing", at: Date.now() });
      try {
        const result = await syncNow(supabase, user.id);
        announce({ state: "synced", at: Date.now(), ...result });
      } catch (err) {
        console.error("[Sync]", err?.message ?? err);
        announce({ state: "error", at: Date.now(), error: err?.message ?? "Couldn't sync" });
      } finally {
        running.current = false;
        if (again.current) {
          again.current = false;
          run();
        }
      }
    };
    const soon = () => {
      clearTimeout(timer.current);
      timer.current = setTimeout(run, 2500);
    };
    const onVisible = () => document.visibilityState === "visible" && run();

    run();
    window.addEventListener(LOCAL_CHANGE_EVENT, soon);
    window.addEventListener("online", run);
    document.addEventListener("visibilitychange", onVisible);
    const every = setInterval(run, 5 * 60 * 1000);
    return () => {
      clearTimeout(timer.current);
      clearInterval(every);
      window.removeEventListener(LOCAL_CHANGE_EVENT, soon);
      window.removeEventListener("online", run);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [user, supabase]);

  return null;
}
