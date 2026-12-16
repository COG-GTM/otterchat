// React's server-action reply decoder rejects with this message when the request body ends
// while it still references parts that were never sent (truncated or hand-crafted payloads,
// e.g. scanners POSTing a `Next-Action` header). No action code runs, so it is not an app error.
const MALFORMED_REPLY_MESSAGE = "Connection closed.";

export function isMalformedServerActionBody(
  error: unknown,
  context: { readonly routeType: string },
): boolean {
  return (
    context.routeType === "action" &&
    error instanceof Error &&
    error.message === MALFORMED_REPLY_MESSAGE
  );
}
