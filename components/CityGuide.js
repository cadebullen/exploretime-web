"use client";

import { useKeyed } from "@/lib/useClient";
import { useEffect, useState } from "react";

const API = "https://en.wikivoyage.org/w/api.php";
const WANT = [
  [/^understand$/i, "About the city"],
  [/^get around$/i, "Getting around"],
  [/^stay safe$/i, "Staying safe"],
  [/^stay healthy$/i, "Water and health"],
  [/^go next$/i, "Day trips and nearby"],
];
const MAX = 520;

async function json(params) {
  const q = new URLSearchParams({ format: "json", origin: "*", redirects: "1", ...params });
  const res = await fetch(`${API}?${q}`);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

// The first paragraphs of a section's HTML as plain text, cut at a sentence.
function plain(html) {
  const doc = new DOMParser().parseFromString(html, "text/html");
  doc.querySelectorAll("sup, .mw-editsection, table, style, .listing-metadata").forEach((n) => n.remove());
  let text = "";
  for (const p of doc.querySelectorAll("p")) {
    const t = p.textContent.replace(/\s+/g, " ").trim();
    if (t.length < 40) continue;
    text = text ? `${text} ${t}` : t;
    if (text.length > MAX) break;
  }
  if (text.length <= MAX) return text;
  const cut = text.slice(0, MAX);
  const end = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("! "), cut.lastIndexOf("? "));
  return end > 200 ? cut.slice(0, end + 1) : `${cut.trim()}…`;
}

// A short city guide from Wikivoyage (free to reuse with credit): what the
// city is like, getting around, staying safe, water and health, and day
// trips (its "Go next" section). Each part
// links to the full guide. Shows nothing if Wikivoyage has no page for it.
export function useCityGuide(city) {
  const [guide, setFor] = useKeyed(city || null, undefined); // undefined loading, null none
  useEffect(() => {
    if (!city) return;
    let cancelled = false;
    (async () => {
      const s = await json({ action: "parse", page: city, prop: "sections" });
      if (s.error || !s.parse) return null;
      const title = s.parse.title;
      const picks = WANT.map(([re, label]) => {
        const sec = s.parse.sections.find((x) => x.toclevel === 1 && re.test(x.line.replace(/<[^>]+>/g, "").trim()));
        return sec && { label, index: sec.index, anchor: sec.anchor };
      }).filter(Boolean);
      if (!picks.length) return null;
      const parts = await Promise.all(
        picks.map(async (p) => {
          const t = await json({ action: "parse", page: title, prop: "text", section: p.index, disabletoc: "1" });
          const text = t.parse?.text?.["*"] ? plain(t.parse.text["*"]) : "";
          return text && { label: p.label, text, url: `https://en.wikivoyage.org/wiki/${encodeURIComponent(title.replace(/ /g, "_"))}#${p.anchor}` };
        }),
      );
      const sections = parts.filter(Boolean);
      return sections.length ? { title, url: `https://en.wikivoyage.org/wiki/${encodeURIComponent(title.replace(/ /g, "_"))}`, sections } : null;
    })()
      .then((g) => !cancelled && setFor(city, g))
      .catch(() => !cancelled && setFor(city, null));
    return () => {
      cancelled = true;
    };
  }, [city, setFor]);
  return city ? guide : null;
}
