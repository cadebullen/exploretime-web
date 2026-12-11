import { redirect } from "next/navigation";

// Old address for adding a trip.
export default function OldOnboarding() {
  redirect("/trips/new");
}
