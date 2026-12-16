import * as Sentry from "@sentry/nextjs";

import { isMalformedServerActionPayloadError } from "./lib/server-action-payload-error.ts";

export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    await import("./sentry.server.config");
  }

  if (process.env.NEXT_RUNTIME === "edge") {
    await import("./sentry.edge.config");
  }
}

// Malformed server action payloads are client garbage, not app bugs: group them
// into one warning issue instead of opening a new error issue per payload shape.
export const onRequestError: typeof Sentry.captureRequestError = (error, request, context) => {
  if (!isMalformedServerActionPayloadError(error, context.routeType)) {
    Sentry.captureRequestError(error, request, context);
    return;
  }

  Sentry.withScope((scope) => {
    scope.setLevel("warning");
    scope.setFingerprint(["malformed-server-action-payload"]);
    Sentry.captureRequestError(error, request, context);
  });
};
