"use client";

import { getTrips, updateTrip } from "@/lib/storage";
import { pushTripNow } from "@/lib/sync";

// Makes sure a local trip is in the account with the given visibility, and
// returns its id there. Used when sharing a trip or attaching it to a post.
// Visibility is saved on the trip, so it syncs like everything else.
export async function shareTrip(supabase, userId, tripId, visibility) {
  updateTrip(tripId, { visibility });
  return pushTripNow(supabase, tripId);
}

export function myTrips() {
  return getTrips();
}
