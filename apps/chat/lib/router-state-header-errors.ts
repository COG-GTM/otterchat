// Next's parseAndValidateFlightRouterState throws these when a client sends a bad
// `Next-Router-State-Tree` header (e.g. scripted scanners). They are bad client input, not app bugs,
// and Next strips that header before proxy.ts runs, so they can only be filtered at reporting time.
const ROUTER_STATE_HEADER_ERRORS = new Set([
  "The router state header was sent but could not be parsed.",
  "The router state header was too large.",
  "Multiple router state headers were sent. This is not allowed.",
]);

export function isRouterStateHeaderError(error: unknown): boolean {
  return error instanceof Error && ROUTER_STATE_HEADER_ERRORS.has(error.message);
}
