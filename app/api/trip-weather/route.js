import { apiError, isIsoDate, missingEnv, rateLimit } from "@/lib/api";
import { coordsForPlace } from "@/lib/placesServer";
import { describeWeatherCode, isWet } from "@/lib/weatherCodes";

// GET /api/trip-weather?placeId=<destination place id>&start=YYYY-MM-DD&end=YYYY-MM-DD
// → { timezone, days: [{ date, kind, icon, condition, max, min, rainChance | rainyYears, years }] }
// Each day of a trip: the forecast where Open-Meteo has one (~16 days ahead),
// otherwise typical weather for that date from the last 3 years. °C.

const MAX_DAYS = 60; // longer trips get weather for the first 60 days

const avg = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const round = (x) => (x === null ? null : Math.round(x));

function datesBetween(start, end) {
  const out = [];
  const d = new Date(`${start}T12:00:00Z`);
  const last = new Date(`${end}T12:00:00Z`);
  while (d <= last && out.length < MAX_DAYS) {
    out.push(d.toISOString().slice(0, 10));
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return out;
}

function shiftYear(date, years) {
  const y = Number(date.slice(0, 4)) - years;
  const md = date.slice(5) === "02-29" ? "02-28" : date.slice(5);
  return `${y}-${md}`;
}

export async function GET(request) {
  const limited = await rateLimit(request, "trip-weather", { limit: 60 });
  if (limited) return limited;

  const { searchParams } = new URL(request.url);
  const start = searchParams.get("start");
  const end = searchParams.get("end");
  if (!isIsoDate(start) || !isIsoDate(end) || end < start) {
    return apiError("Invalid 'start' / 'end' (YYYY-MM-DD)");
  }

  const noKey = missingEnv("PLACES_KEY");
  if (noKey) return noKey;

  const coords = await coordsForPlace(searchParams.get("placeId"));
  if (!coords) return apiError("Couldn't locate the destination", 404);
  const [lat, lng] = coords.split(",");
  const dates = datesBetween(start, end);

  try {
    // Forecast for the next 16 days (also tells us the time zone).
    const fParams = new URLSearchParams({
      latitude: lat,
      longitude: lng,
      daily: "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max",
      timezone: "auto",
      forecast_days: "16",
    });
    const fRes = await fetch(`https://api.open-meteo.com/v1/forecast?${fParams}`, {
      next: { revalidate: 3 * 3600 },
    });
    const f = await fRes.json();
    const forecastByDate = {};
    (f.daily?.time ?? []).forEach((date, i) => {
      forecastByDate[date] = {
        date,
        kind: "forecast",
        ...describeWeatherCode(f.daily.weather_code[i]),
        max: round(f.daily.temperature_2m_max[i]),
        min: round(f.daily.temperature_2m_min[i]),
        rainChance: f.daily.precipitation_probability_max[i] ?? null,
      };
    });

    // Typical weather for the rest, from the same dates in the last 3 years
    // (one request per year).
    const rest = dates.filter((d) => !forecastByDate[d]);
    const pastByDate = {};
    if (rest.length) {
      const now = new Date();
      const years = [1, 2, 3].filter(
        (n) => new Date(`${shiftYear(rest[rest.length - 1], n)}T00:00:00`) < now,
      );
      const yearly = await Promise.all(
        years.map(async (n) => {
          const params = new URLSearchParams({
            latitude: lat,
            longitude: lng,
            start_date: shiftYear(rest[0], n),
            end_date: shiftYear(rest[rest.length - 1], n),
            daily: "weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum",
            timezone: "auto",
          });
          try {
            const res = await fetch(`https://archive-api.open-meteo.com/v1/archive?${params}`, {
              next: { revalidate: 7 * 86400 },
            });
            const d = await res.json();
            const out = {};
            (d.daily?.time ?? []).forEach((date, i) => {
              out[date.slice(5)] = {
                code: d.daily.weather_code[i],
                max: d.daily.temperature_2m_max[i],
                min: d.daily.temperature_2m_min[i],
                rain: d.daily.precipitation_sum[i] ?? 0,
              };
            });
            return out;
          } catch {
            return {};
          }
        }),
      );
      for (const date of rest) {
        const md = date.slice(5) === "02-29" ? "02-28" : date.slice(5);
        const found = yearly.map((y) => y[md]).filter((r) => r && r.max !== null);
        if (!found.length) continue;
        const rainyYears = found.filter((r) => r.rain >= 1).length;
        const commonDry = found.map((r) => r.code).find((c) => !isWet(c)) ?? 2;
        pastByDate[date] = {
          date,
          kind: "typical",
          ...(rainyYears * 2 > found.length ? describeWeatherCode(61) : describeWeatherCode(commonDry)),
          max: round(avg(found.map((r) => r.max))),
          min: round(avg(found.map((r) => r.min))),
          rainyYears,
          years: found.length,
        };
      }
    }

    return Response.json({
      timezone: f.timezone ?? null,
      days: dates.map((d) => forecastByDate[d] ?? pastByDate[d] ?? { date: d, kind: "none" }),
    });
  } catch (err) {
    console.error("[Trip weather]", err.message);
    return apiError("Couldn't load trip weather", 502);
  }
}
