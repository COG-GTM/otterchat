import * as Sentry from "@sentry/nextjs";
import type { Instrumentation } from "next";

import { isMalformedServerActionBody } from "./lib/request-error";

export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    await import("./sentry.server.config");
  }

  if (process.env.NEXT_RUNTIME === "edge") {
    await import("./sentry.edge.config");
  }
}

export const onRequestError: Instrumentation.onRequestError = (error, request, context) => {
  if (isMalformedServerActionBody(error, context)) return;

  Sentry.captureRequestError(error, request, context);
};
