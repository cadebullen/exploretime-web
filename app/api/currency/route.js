import { apiError, missingEnv, rateLimit } from "@/lib/api";

const CODE = /^[A-Z]{3}$/;

// GET /api/currency?from=USD&to=EUR → { from, to, rate }
export async function GET(request) {
  const limited = await rateLimit(request, "currency", { limit: 30 });
  if (limited) return limited;

  const { searchParams } = new URL(request.url);
  const from = (searchParams.get("from") ?? "USD").toUpperCase();
  const to = searchParams.get("to")?.toUpperCase();

  if (!to) return apiError("Missing 'to' currency code");
  if (!CODE.test(from) || !CODE.test(to)) {
    return apiError("Currency codes must be 3 letters, e.g. USD");
  }
  if (from === to) return Response.json({ from, to, rate: 1 });

  const noKey = missingEnv("FXRATES_CURRENCY_CONVERTOR_API_KEY");
  if (noKey) return noKey;

  const params = new URLSearchParams({
    base: from,
    currencies: to,
    api_key: process.env.FXRATES_CURRENCY_CONVERTOR_API_KEY,
  });

  try {
    const res = await fetch(`https://api.fxratesapi.com/latest?${params}`, {
      next: { revalidate: 3600 },
    });
    const data = await res.json();

    if (!data.success) {
      console.error("[Currency API]", data.error ?? data.description ?? res.status);
      return apiError("Currency service error", 502);
    }

    const rate = data.rates?.[to];
    if (typeof rate !== "number") return apiError(`Unknown currency '${to}'`, 404);
    return Response.json({ from, to, rate });
  } catch (err) {
    console.error("[Currency API]", err);
    return apiError("Currency service unreachable", 502);
  }
}
