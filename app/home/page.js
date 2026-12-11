import { redirect } from "next/navigation";

// Old address for "Your trips".
export default function OldHome() {
  redirect("/trips");
}
