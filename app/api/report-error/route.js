import { rateLimit } from "@/lib/api";
import { logError } from "@/lib/errorLog";

// POST { message, stack?, path?, kind? } from the browser (lib/reportError.js).
// Always answers 204, so a broken page can't learn anything or loop.
export async function POST(request) {
  const limited = await rateLimit(request, "report-error", { limit: 30, windowSec: 60 });
  if (limited) return new Response(null, { status: 204 });
  try {
    const text = await request.text();
    if (text.length <= 20_000) {
      const b = JSON.parse(text);
      if (typeof b?.message === "string" && b.message) {
        await logError({
          source: "client",
          message: b.message,
          stack: typeof b.stack === "string" ? b.stack : null,
          path: typeof b.path === "string" ? b.path : null,
          context: { kind: typeof b.kind === "string" ? b.kind.slice(0, 40) : "error" },
          userAgent: request.headers.get("user-agent"),
        });
      }
    }
  } catch {
    // Not JSON: ignore.
  }
  return new Response(null, { status: 204 });
}
