// Next.js server instrumentation. onRequestError: every error the server
// catches while rendering a page or running an API route is stored in the
// app_errors table (lib/errorLog.js), scrubbed of secrets.
export async function onRequestError(error, request, context) {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { logError } = await import("@/lib/errorLog");
  await logError({
    source: "server",
    message: error?.message ?? String(error),
    stack: error?.stack,
    path: request?.path,
    context: {
      digest: error?.digest ?? null,
      method: request?.method ?? null,
      route: context?.routePath ?? null,
      type: context?.routeType ?? null,
    },
    userAgent: Array.isArray(request?.headers?.["user-agent"]) ? request.headers["user-agent"][0] : request?.headers?.["user-agent"],
  });
}
