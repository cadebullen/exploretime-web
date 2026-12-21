"use client";

// Temperature unit (°F or °C), remembered in the browser and shared across
// the app. Weather data is in °C; convert when showing it.

import { useSyncExternalStore } from "react";

const KEY = "tempUnit";
const EVENT = "exploretime:tempunit";

function defaultUnit() {
  if (typeof navigator === "undefined") return "C";
  // Fahrenheit in the US and a few other places that use it.
  return /-(US|LR|MM|BS|BZ|KY|PW)$/i.test(navigator.language || "") ? "F" : "C";
}

export function getTempUnit() {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved === "F" || saved === "C") return saved;
  } catch {}
  return defaultUnit();
}

export function setTempUnit(unit) {
  try {
    localStorage.setItem(KEY, unit);
  } catch {}
  window.dispatchEvent(new CustomEvent(EVENT, { detail: unit }));
}

// [unit, setUnit]; components using it update together when it changes.
const subscribeUnit = (onChange) => {
  window.addEventListener(EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
};

export function useTempUnit() {
  const unit = useSyncExternalStore(subscribeUnit, getTempUnit, () => "C");
  return [unit, setTempUnit];
}

// Number in the chosen unit, rounded. null stays null.
export function toUnit(celsius, unit) {
  if (celsius === null || celsius === undefined || Number.isNaN(celsius)) return null;
  return Math.round(unit === "F" ? (celsius * 9) / 5 + 32 : celsius);
}

// "75°" (no unit letter) or "75°F" with withUnit.
export function formatTemp(celsius, unit, withUnit = false) {
  const v = toUnit(celsius, unit);
  if (v === null) return "–";
  return `${v}°${withUnit ? unit : ""}`;
}
