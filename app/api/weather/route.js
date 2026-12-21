import { apiError, intParam, missingEnv, rateLimit } from "@/lib/api";
import { coordsForPlace } from "@/lib/placesServer";

// weatherapi.com condition codes -> emoji
function conditionEmoji(code, isDay) {
  if (code === 1000) return isDay ? "☀️" : "🌙";
  if ([1003].includes(code)) return "⛅️";
  if ([1006, 1009].includes(code)) return "☁️";
  if ([1030, 1135, 1147].includes(code)) return "🌫️";
  if ([1087, 1273, 1276, 1279, 1282].includes(code)) return "⛈️";
  if ([1066, 1114, 1117, 1210, 1213, 1216, 1219, 1222, 1225, 1255, 1258].includes(code)) return "❄️";
  if ([1069, 1072, 1168, 1171, 1198, 1201, 1204, 1207, 1237, 1249, 1252, 1261, 1264].includes(code)) return "🌨️";
  if ([1063, 1150, 1153, 1180, 1183, 1240].includes(code)) return "🌦️";
  if ([1186, 1189, 1192, 1195, 1243, 1246].includes(code)) return "🌧️";
  return "🌡️";
}

export async function GET(request) {
  const limited = await rateLimit(request, "weather", { limit: 60 });
  if (limited) return limited;

  const { searchParams } = new URL(request.url);
  const city = searchParams.get("city")?.trim();
  const placeId = searchParams.get("placeId");
  const wantForecast = searchParams.get("forecast") === "true";
  const days = intParam(searchParams.get("days"), { min: 1, max: 10, fallback: 10 });

  if (!city && !placeId) return apiError("Missing 'city' or 'placeId' parameter");
  if (city && city.length > 100) return apiError("'city' is too long");

  const noKey = missingEnv("WEATHER_API_KEY");
  if (noKey) return noKey;

  // Prefer exact coordinates from the place id; fall back to the city name.
  const q = (await coordsForPlace(placeId)) ?? city;
  if (!q) return apiError("Location not found", 404);

  const params = new URLSearchParams({
    key: process.env.WEATHER_API_KEY,
    q,
    days: String(days),
    aqi: "no",
  });

  try {
    const res = await fetch(`https://api.weatherapi.com/v1/forecast.json?${params}`, {
      next: { revalidate: 1800 },
    });
    const data = await res.json();

    if (data.error) {
      console.error("[Weather API]", data.error.code, data.error.message);
      // 1006 = no location matched; anything else is a key/quota/server issue.
      return data.error.code === 1006
        ? apiError("Location not found", 404)
        : apiError("Weather service error", 502);
    }

    const { current, forecast } = data;

    const currentOut = {
      temp: Math.round(current.temp_c),
      feels_like: Math.round(current.feelslike_c),
      condition: current.condition.text,
      icon: conditionEmoji(current.condition.code, current.is_day === 1),
      humidity: current.humidity,
      wind: Math.round(current.wind_kph),
    };

    if (!wantForecast) {
      return Response.json(currentOut);
    }

    const forecastOut = forecast.forecastday.map((fd) => ({
      date: fd.date,
      icon: conditionEmoji(fd.day.condition.code, true),
      maxTemp: Math.round(fd.day.maxtemp_c),
      minTemp: Math.round(fd.day.mintemp_c),
      condition: fd.day.condition.text,
      rain: fd.day.daily_chance_of_rain,
    }));

    return Response.json({ current: currentOut, forecast: forecastOut });
  } catch (err) {
    console.error("[Weather API]", err);
    return apiError("Weather service unreachable", 502);
  }
}
