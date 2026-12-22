"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

// The site root has no page of its own: returning visitors go to their trips,
// new ones to add a trip. Which one is only known in the browser, so on a full
// page load an inline script redirects while the HTML is still being read,
// without waiting for the app's JavaScript. Browsers don't run inline scripts
// on in-app navigation (signing out), so the effect covers that.
const redirectScript = `(function(){var d;try{d=localStorage.getItem("onboardingComplete")}catch(e){}window.__homeRedirect=1;location.replace(d==="true"?"/trips":"/trips/new")})()`;

export default function Home() {
  const router = useRouter();

  useEffect(() => {
    if (window.__homeRedirect) return; // the script is already on it
    const done = localStorage.getItem("onboardingComplete");
    router.replace(done === "true" ? "/trips" : "/trips/new");
  }, [router]);

  return (
    <script
      type={typeof window === "undefined" ? "text/javascript" : "text/plain"}
      suppressHydrationWarning
      dangerouslySetInnerHTML={{ __html: redirectScript }}
    />
  );
}
