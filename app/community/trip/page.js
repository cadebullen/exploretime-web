import { redirect } from "next/navigation";

// Shared trips live at /community/trip/<id>; without an id, go to Community.
export default function CommunityTripIndex() {
  redirect("/community");
}
