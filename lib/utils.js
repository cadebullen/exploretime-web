import { countryFor } from "@/lib/countries";

export const ACCENT = "#FF9F43";
// Dark text color for use on top of the accent.
export const ACCENT_INK = "#1A1006";

export function formatDate(iso) {
  return new Date(iso).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
}

export function getDaysUntil(dateStr) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const target = new Date(dateStr);
  target.setHours(0, 0, 0, 0);
  return Math.ceil((target - today) / (1000 * 60 * 60 * 24));
}

export function getDaysArray(startDate, endDate) {
  const days = [];
  let cur = new Date(startDate);
  const end = new Date(endDate);
  let i = 1;
  while (cur <= end) {
    days.push({ label: `Day ${i}`, date: new Date(cur) });
    cur.setDate(cur.getDate() + 1);
    i++;
  }
  return days;
}

// "2026-12-10" for a date in local time; the key each day's plan is saved under.
export function dayKey(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function getCityName(destination) {
  return destination?.split(",")[0] ?? "";
}

// Best-effort city → ISO 4217 currency code
const CITY_CURRENCY = {
  // Asia
  tokyo: "JPY",
  osaka: "JPY",
  kyoto: "JPY",
  beijing: "CNY",
  shanghai: "CNY",
  "hong kong": "HKD",
  seoul: "KRW",
  bangkok: "THB",
  singapore: "SGD",
  mumbai: "INR",
  delhi: "INR",
  bangalore: "INR",
  dubai: "AED",
  istanbul: "TRY",
  taipei: "TWD",
  jakarta: "IDR",
  kuala: "MYR",
  manila: "PHP",
  // Europe
  london: "GBP",
  paris: "EUR",
  berlin: "EUR",
  rome: "EUR",
  madrid: "EUR",
  barcelona: "EUR",
  amsterdam: "EUR",
  vienna: "EUR",
  zurich: "CHF",
  prague: "CZK",
  warsaw: "PLN",
  stockholm: "SEK",
  oslo: "NOK",
  copenhagen: "DKK",
  lisbon: "EUR",
  athens: "EUR",
  budapest: "HUF",
  brussels: "EUR",
  // Americas
  toronto: "CAD",
  vancouver: "CAD",
  montreal: "CAD",
  "mexico city": "MXN",
  cancun: "MXN",
  "sao paulo": "BRL",
  "rio de janeiro": "BRL",
  "buenos aires": "ARS",
  bogota: "COP",
  lima: "PEN",
  // Oceania
  sydney: "AUD",
  melbourne: "AUD",
  auckland: "NZD",
  // Africa / Middle East
  cairo: "EGP",
  nairobi: "KES",
  "cape town": "ZAR",
  johannesburg: "ZAR",
  lagos: "NGN",
  tel: "ILS",
};

// Local currency for a destination: from its country when known, otherwise
// from the city list. null when neither is known.
export function getCurrencyForCity(destination) {
  const country = countryFor(destination);
  if (country) return country.currency;
  const city = destination?.split(",")[0].toLowerCase().trim() ?? "";
  return CITY_CURRENCY[city] ?? null;
}

// Date-range picking for react-day-picker's onSelect(selected, clickedDay).
// The picker's own logic makes the first click a complete one-day range, so
// we handle clicks ourselves: first click sets the start, second click sets
// the end (clicking the start again makes a one-day trip), and a click after
// a complete range starts a new one.
export function nextRange(range, day) {
  if (!day) return range;
  if (!range?.from || range.to) return { from: day, to: undefined };
  return day < range.from
    ? { from: day, to: range.from }
    : { from: range.from, to: day };
}
