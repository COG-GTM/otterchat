// Thrown by server actions when the request has no signed-in viewer. This is an
// expected rejection (e.g. a script calling an action without a session), so
// instrumentation.ts keeps it out of Sentry. Matched by `name` because the
// instrumentation bundle may not share this class identity with action bundles.
export const UNAUTHENTICATED_ERROR_NAME = "UnauthenticatedError";

export class UnauthenticatedError extends Error {
  constructor(message = "Sign in to continue.") {
    super(message);
    this.name = UNAUTHENTICATED_ERROR_NAME;
  }
}
