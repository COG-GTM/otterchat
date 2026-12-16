import * as Sentry from "@sentry/nextjs";
import type { Instrumentation } from "next";

import { isRouterStateHeaderError } from "./lib/router-state-header-errors";

export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    await import("./sentry.server.config");
  }

  if (process.env.NEXT_RUNTIME === "edge") {
    await import("./sentry.edge.config");
  }
}

export const onRequestError: Instrumentation.onRequestError = (error, request, context) => {
  if (isRouterStateHeaderError(error)) return;
  Sentry.captureRequestError(error, request, context);
};
