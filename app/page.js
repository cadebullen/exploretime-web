"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

export default function Home() {
  const router = useRouter();

  useEffect(() => {
    const done = localStorage.getItem("onboardingComplete");
    if (done === "true") {
      router.replace("/trips");
    } else {
      router.replace("/trips/new");
    }
  }, [router]);

  return null;
}
