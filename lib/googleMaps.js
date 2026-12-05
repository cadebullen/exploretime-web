export const MAPS_KEY = process.env.NEXT_PUBLIC_MAPS_KEY;
// Advanced markers need a map ID. DEMO_MAP_ID works for development; for
// production create a map ID in Google Cloud and set NEXT_PUBLIC_MAPS_MAP_ID.
export const MAP_ID = process.env.NEXT_PUBLIC_MAPS_MAP_ID || "DEMO_MAP_ID";

// Loads the Google Maps JavaScript API once per page.
let mapsPromise = null;
export function loadGoogleMaps() {
  if (typeof window === "undefined") return Promise.reject(new Error("no window"));
  if (window.google?.maps?.Map) return Promise.resolve(window.google.maps);
  if (mapsPromise) return mapsPromise;
  mapsPromise = new Promise((resolve, reject) => {
    window.__exploreTimeMapsReady = () => resolve(window.google.maps);
    const script = document.createElement("script");
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(MAPS_KEY)}&v=weekly&libraries=geometry,marker&loading=async&callback=__exploreTimeMapsReady`;
    script.async = true;
    script.onerror = () => {
      mapsPromise = null;
      reject(new Error("Couldn't load Google Maps"));
    };
    document.head.appendChild(script);
  });
  return mapsPromise;
}

