// Checking and trimming a signed-out visitor's plan before it's stored as a
// guest view link (app/api/guest-share). Only plan fields survive: never the
// budget, checklist or other trip data, nor notes or booking details on
// stops. Shared by the route and its tests.

import { createHash, randomBytes } from "node:crypto";

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const TIME_BLOCKS = new Set(["Morning", "Afternoon", "Evening"]);
const PRIVATE_STOP_FIELDS = ["booked", "bookedVia", "note", "notes", "confirmation", "bookingRef", "price", "cost"];
const MAX_ITEMS = 400;
const MAX_DAYS = 120;
export const MAX_PLAN_BYTES = 250_000;

export const newToken = () => randomBytes(16).toString("hex");
export const newManageKey = () => randomBytes(24).toString("hex");
export const hashKey = (key) => createHash("sha256").update(String(key)).digest("hex");
export const isToken = (t) => typeof t === "string" && /^[0-9a-f]{32}$/.test(t);
export const isManageKey = (k) => typeof k === "string" && /^[0-9a-f]{48}$/.test(k);

const text = (v, max) => (typeof v === "string" && v ? v.slice(0, max) : null);
const minutes = (v) => (Number.isInteger(v) && v >= 0 && v <= 1439 ? v : null);
const coord = (v, lim) => (Number.isFinite(v) && Math.abs(v) <= lim ? v : null);
const plainObject = (v) => v && typeof v === "object" && !Array.isArray(v);

function cleanStop(place) {
  if (!plainObject(place)) return {};
  const out = { ...place };
  PRIVATE_STOP_FIELDS.forEach((f) => delete out[f]);
  return out;
}

// The plan to store, or throws an Error with a message for the person.
export function cleanPlan(input) {
  if (!plainObject(input) || !plainObject(input.trip)) throw new Error("Missing trip");
  const t = input.trip;
  if (!DAY.test(t.start_date ?? "") || !DAY.test(t.end_date ?? "") || t.end_date < t.start_date) {
    throw new Error("Trip needs valid dates");
  }
  const days = (Array.isArray(input.days) ? input.days : []).slice(0, MAX_DAYS)
    .filter((d) => DAY.test(d?.day ?? ""))
    .map((d) => ({
      day: d.day,
      start_place: plainObject(d.start_place) ? cleanStop(d.start_place) : null,
      start_time: minutes(d.start_time),
    }));
  const items = (Array.isArray(input.items) ? input.items : []).slice(0, MAX_ITEMS)
    .filter((i) => DAY.test(i?.day ?? ""))
    .map((i, n) => ({
      day: i.day,
      position: Number.isInteger(i.position) ? i.position : n,
      place_id: text(i.place_id, 300),
      name: text(i.name, 200) ?? "Untitled stop",
      category: text(i.category, 40),
      time_block: TIME_BLOCKS.has(i.time_block) ? i.time_block : null,
      fixed_time: minutes(i.fixed_time),
      lat: coord(i.lat, 90),
      lng: coord(i.lng, 180),
      place: cleanStop(i.place),
    }));
  const plan = {
    trip: {
      title: text(t.title, 120),
      destination: text(t.destination, 200) ?? "Trip",
      place_id: text(t.place_id, 300),
      start_date: t.start_date,
      end_date: t.end_date,
      activity_profile: plainObject(t.activity_profile) ? t.activity_profile : null,
    },
    days,
    items,
  };
  if (JSON.stringify(plan).length > MAX_PLAN_BYTES) throw new Error("This trip is too big to share as a guest");
  return plan;
}
