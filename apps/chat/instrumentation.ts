import * as Sentry from "@sentry/nextjs";

import { UNAUTHENTICATED_ERROR_NAME } from "./lib/auth-errors";

export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    await import("./sentry.server.config");
  }

  if (process.env.NEXT_RUNTIME === "edge") {
    await import("./sentry.edge.config");
  }
}

export const onRequestError: typeof Sentry.captureRequestError = (error, request, context) => {
  if (error instanceof Error && error.name === UNAUTHENTICATED_ERROR_NAME) {
    return;
  }

  return Sentry.captureRequestError(error, request, context);
};
