"use client";

import { getTrips, updateTrip, setTripCloudInfo } from "@/lib/storage";
import { pushTrip } from "@/lib/cloudSync";

// Makes sure a local trip is in the account with the given visibility, and
// returns its id there. Used when sharing a trip or attaching it to a post.
export async function shareTrip(supabase, userId, tripId, visibility) {
  const trip = updateTrip(tripId, { visibility });
  const cloudId = await pushTrip(supabase, userId, trip);
  setTripCloudInfo(tripId, { cloudId });
  return cloudId;
}

export function myTrips() {
  return getTrips();
}
