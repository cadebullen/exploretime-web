"use client";

import { clearLocalTrips } from "@/lib/sync";

// Deletes the account and everything in it (app/api/account/delete), then
// signs out and clears this browser's copy of the trips. Can't be undone:
// ask first. Throws with a readable message if it didn't work.
export async function deleteAccount(supabase) {
  const res = await fetch("/api/account/delete", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ confirm: "delete my account" }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Couldn't delete your account. Try again.");
  await supabase.auth.signOut().catch(() => {});
  clearLocalTrips();
  return true;
}
