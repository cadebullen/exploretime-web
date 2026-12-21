"use client";

import { useEffect, useRef, useState } from "react";

// Renders its children only once this spot is near the screen, so cards
// further down a page don't load data (or cost API calls) until someone
// scrolls toward them. `minHeight` keeps the page from jumping meanwhile.
export default function WhenVisible({ children, minHeight = 160, margin = "300px" }) {
  const ref = useRef(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || seen) return;
    if (typeof IntersectionObserver === "undefined") {
      const t = setTimeout(() => setSeen(true), 0);
      return () => clearTimeout(t);
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setSeen(true);
          io.disconnect();
        }
      },
      { rootMargin: margin },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [seen, margin]);
  return seen ? children : <div ref={ref} style={{ minHeight }} aria-hidden="true" />;
}
