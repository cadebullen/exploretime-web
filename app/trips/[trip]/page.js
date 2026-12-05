"use client";

import { useEffect } from "react";
import { useParams, useRouter } from "next/navigation";

// /trips/<slug> opens the plan for Day 1.
export default function TripIndex() {
  const params = useParams();
  const router = useRouter();
  useEffect(() => {
    router.replace(`/trips/${params.trip}/day/1`);
  }, [params.trip, router]);
  return null;
}
