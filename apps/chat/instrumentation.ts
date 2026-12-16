import * as Sentry from "@sentry/nextjs";
import type { Instrumentation } from "next";

export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    await import("./sentry.server.config");
  }

  if (process.env.NEXT_RUNTIME === "edge") {
    await import("./sentry.edge.config");
  }
}

export const onRequestError: Instrumentation.onRequestError = (error, request, context) => {
  // React's server-action reply decoder rejects with this when the body references parts it never
  // sent (truncated or hand-crafted payloads, e.g. scanners). No action code runs, so skip Sentry.
  if (context.routeType === "action" && error instanceof Error && error.message === "Connection closed.") {
    return;
  }

  Sentry.captureRequestError(error, request, context);
};
