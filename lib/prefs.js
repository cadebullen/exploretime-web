// App-wide preferences saved in this browser (Settings page).
const HOME_CURRENCY_KEY = "homeCurrency";
const CLOCK_KEY = "clockFormat";

const isBrowser = () => typeof window !== "undefined";

export function getHomeCurrency() {
  if (!isBrowser()) return "USD";
  return localStorage.getItem(HOME_CURRENCY_KEY) || "USD";
}

export function setHomeCurrency(code) {
  localStorage.setItem(HOME_CURRENCY_KEY, code);
}

export function getClockFormat() {
  if (!isBrowser()) return "12";
  return localStorage.getItem(CLOCK_KEY) || "12";
}

export function setClockFormat(value) {
  localStorage.setItem(CLOCK_KEY, value);
}

export function formatMoney(amount, currency) {
  try {
    return new Intl.NumberFormat("en-US", { style: "currency", currency, maximumFractionDigits: amount % 1 ? 2 : 0 }).format(amount);
  } catch {
    return `${amount.toFixed(2)} ${currency}`;
  }
}
