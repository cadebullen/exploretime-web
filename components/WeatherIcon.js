// Line weather icons (2px stroke) in the design system's style, chosen from a
// condition description like "Patchy rain nearby" or "Partly cloudy".

function kind(condition = "") {
  const c = condition.toLowerCase();
  if (/thunder|storm/.test(c)) return "storm";
  if (/snow|sleet|ice|blizzard|freezing/.test(c)) return "snow";
  if (/rain|drizzle|shower/.test(c)) return "rain";
  if (/fog|mist|haze/.test(c)) return "fog";
  if (/partly|mostly clear|partial/.test(c)) return "partly";
  if (/cloud|overcast/.test(c)) return "cloud";
  if (/clear|sun/.test(c)) return "sun";
  return "cloud";
}

const CLOUD = "M7 18h10a4 4 0 0 0 0-8 6 6 0 0 0-11.5 1.5A3.3 3.3 0 0 0 7 18z";
const CLOUD_HIGH = "M7 15h10a4 4 0 0 0 0-8 6 6 0 0 0-11.5 1.5A3.3 3.3 0 0 0 7 15z";

export default function WeatherIcon({ condition, size = 28, className = "" }) {
  const k = kind(condition);
  const common = {
    "aria-hidden": true,
    width: size,
    height: size,
    viewBox: "0 0 24 24",
    fill: "none",
    strokeWidth: 2,
    strokeLinecap: "round",
    strokeLinejoin: "round",
    className,
  };
  if (k === "sun") {
    return (
      <svg {...common} stroke="#C98A00">
        <circle cx="12" cy="12" r="4.5" />
        <path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
      </svg>
    );
  }
  if (k === "partly") {
    return (
      <svg {...common} stroke="var(--ink-muted)">
        <path d="M8 3.5v1.5M3.5 8H5M4.8 4.8l1 1M11.2 4.8l-1 1" stroke="#C98A00" />
        <path d="M5.6 10.4A3 3 0 0 1 10.4 6.5" stroke="#C98A00" />
        <path d={CLOUD} />
      </svg>
    );
  }
  if (k === "rain") {
    return (
      <svg {...common} stroke="var(--lagoon)">
        <path d={CLOUD_HIGH} />
        <path d="M9 18l-1 3M13 18l-1 3M17 18l-1 3" />
      </svg>
    );
  }
  if (k === "storm") {
    return (
      <svg {...common} stroke="var(--ink)">
        <path d={CLOUD_HIGH} />
        <path d="M12 16l-2 4h3l-2 3" stroke="#C98A00" />
      </svg>
    );
  }
  if (k === "snow") {
    return (
      <svg {...common} stroke="var(--harbor)">
        <path d={CLOUD_HIGH} />
        <path d="M9 19h.01M13 21h.01M17 19h.01" strokeWidth="3" />
      </svg>
    );
  }
  if (k === "fog") {
    return (
      <svg {...common} stroke="var(--ink-muted)">
        <path d="M4 9h16M6 13h12M4 17h16" />
      </svg>
    );
  }
  return (
    <svg {...common} stroke="var(--ink-muted)">
      <path d={CLOUD} />
    </svg>
  );
}
