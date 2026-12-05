"use client";

import { useEffect, useState } from "react";

// The current light/dark theme, read from data-theme on <html> and kept in
// sync when ThemeToggle changes it.
export function useTheme() {
  const [theme, setTheme] = useState("light");
  useEffect(() => {
    const root = document.documentElement;
    const read = () => setTheme(root.getAttribute("data-theme") === "dark" ? "dark" : "light");
    read();
    const observer = new MutationObserver(read);
    observer.observe(root, { attributes: true, attributeFilter: ["data-theme"] });
    return () => observer.disconnect();
  }, []);
  return theme;
}

// Sets and remembers the theme. useTheme() picks up the change.
export function setTheme(theme) {
  document.documentElement.setAttribute("data-theme", theme);
  try {
    localStorage.setItem("exploretime-theme", theme);
  } catch {}
}
