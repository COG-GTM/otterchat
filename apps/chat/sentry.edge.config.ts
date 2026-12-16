import * as Sentry from "@sentry/nextjs";

import { dropExpectedChatErrors } from "./lib/chat/errors";
import { isSentryEnabled } from "./lib/sentry-enabled";

Sentry.init({
  enabled: isSentryEnabled(process.env.VERCEL_ENV, process.env.SENTRY_ENABLED),
  dsn: process.env.NEXT_PUBLIC_SENTRY_DSN,
  environment: process.env.VERCEL_ENV ?? "development",
  tracesSampleRate: 1,
  enableLogs: true,
  dataCollection: {},
  beforeSend: (event, hint) =>
    dropExpectedChatErrors(event, hint, (attributes) => {
      Sentry.logger.warn("Chat not found", attributes);
      // beforeSend can run after onRequestError's flush already drained the log buffer.
      void Sentry.flush(2000);
    }),
});
