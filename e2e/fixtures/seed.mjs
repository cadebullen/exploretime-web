// Test users and trips for the signed-in tests, in the LOCAL Supabase only
// (npm run db:local). Everyone is made up, @example.test.
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { createServerClient } from "@supabase/ssr";

export function localEnv() {
  const file = new URL("../local/.env.test", import.meta.url);
  const env = Object.fromEntries(readFileSync(file, "utf8").split(/\r?\n/).filter(Boolean).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]));
  if (!/^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(env.NEXT_PUBLIC_SUPABASE_URL ?? "")) {
    throw new Error("Refusing to run: the test database isn't on this computer.");
  }
  return env;
}

const env = localEnv();
export const APP = "http://localhost:3211";
export const admin = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SECRET_KEY, { auth: { persistSession: false } });

// A new user with a profile. Every call makes a fresh one, so tests can run
// side by side and again without a reset.
export async function makeUser(name) {
  const tag = randomBytes(4).toString("hex");
  const email = `${name.toLowerCase()}-${tag}@example.test`;
  const password = randomBytes(12).toString("hex");
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw error;
  const username = `${name.toLowerCase()}_${tag}`;
  const display = `${name} ${tag}`;
  const { error: e2 } = await admin.from("profiles").update({ username, display_name: display }).eq("id", data.user.id);
  if (e2) throw e2;
  return { id: data.user.id, email, password, username, name: display };
}

// Signs a browser context in, with the same cookies the app sets itself.
export async function signIn(context, user) {
  const jar = new Map();
  const client = createServerClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
    cookies: { getAll: () => [...jar].map(([name, value]) => ({ name, value })), setAll: (list) => list.forEach((c) => jar.set(c.name, c.value)) },
  });
  const { error } = await client.auth.signInWithPassword({ email: user.email, password: user.password });
  if (error) throw error;
  await context.addCookies([...jar].map(([name, value]) => ({ name, value, url: APP, sameSite: "Lax" })));
}

// The link in the newest email to an address (Mailpit catches every email).
export async function emailLink(email) {
  for (let i = 0; i < 40; i++) {
    const list = await fetch(`${env.MAILPIT_URL}/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`).then((r) => r.json());
    if (list.messages?.length) {
      const mail = await fetch(`${env.MAILPIT_URL}/api/v1/message/${list.messages[0].ID}`).then((r) => r.json());
      const link = (mail.HTML ?? mail.Text).match(/https?:\/\/[^"'\s<>)]+\/verify[^"'\s<>)]*/)?.[0];
      if (link) return link.replaceAll("&amp;", "&");
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error("No email arrived");
}

const iso = (n) => { const d = new Date(); d.setDate(d.getDate() + n); d.setHours(12, 0, 0, 0); return d; };
export const dayKey = (n) => { const d = iso(n); return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-"); };

// A 3-day Lisbon trip with two stops on Day 1, as the app keeps it in the
// browser. The SECRET… strings must never reach someone who isn't on the trip.
export function sampleTrip(id = `trip_${randomBytes(5).toString("hex")}`, start = 20) {
  const stop = (pid, name, timeBlock, extra = {}) => ({ id: pid, name, category: "Culture", timeBlock, location: { lat: 38.71, lng: -9.13 }, address: `${name}, Lisbon`, ...extra });
  return {
    id,
    keys: {
      trips: [{ id, destination: "Lisbon, Portugal", placeId: "ChIJlisbon", startDate: iso(start).toISOString(), endDate: iso(start + 2).toISOString() }],
      [`dayActivities:${id}:${dayKey(start)}`]: [
        stop("ChIJcastle", "São Jorge Castle", "Morning", { note: "SECRET-NOTE", booked: true, confirmation: "SECRET-CODE" }),
        stop("ChIJtram", "Tram 28", "Afternoon"),
      ],
      [`dayStart:${id}:${dayKey(start)}`]: { name: "SECRET-HOTEL", address: "SECRET-HOTEL street", location: { lat: 38.7, lng: -9.1 } },
      [`tripActivityProfile:${id}`]: { vibe: "slow-mindful", budget: "hybrid", social: "moderate", interests: ["museums"] },
    },
    active: id,
  };
}
