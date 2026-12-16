const APP_BUILD_FRAME = /[\\/]\.next[\\/]/;
const NEXT_RUNTIME_FRAME = /[\\/]next[\\/]dist[\\/]compiled[\\/]/;
const FLIGHT_SERIALIZATION_ERROR = /\bto Client Components?\b/;

// Next decodes a server action's arguments with React's Flight reply parser
// before the action runs. Malformed payloads (e.g. scanners posting a valid
// `Next-Action` id with a crafted body) throw inside that parser, so the stack
// has Next runtime frames and no frames from the app's own build output.
// Errors Next raises on purpose carry a `__NEXT_ERROR_CODE` (e.g. the 413 body
// size limit, the CSRF origin check) and stay reported as errors; React's
// decoder errors don't have one. React also throws inside the runtime when an
// action returns a value it can't serialize; those plain `Error`s say what
// can't be passed to Client Components and are app bugs. (Native TypeError/SyntaxError
// messages can quote the payload, so they aren't matched on text.)
export function isMalformedServerActionPayloadError(
  error: unknown,
  routeType: string,
): boolean {
  if (
    routeType !== "action" ||
    !(error instanceof Error) ||
    !error.stack ||
    "__NEXT_ERROR_CODE" in error ||
    (error.name === "Error" && FLIGHT_SERIALIZATION_ERROR.test(error.message))
  ) {
    return false;
  }

  // The stack starts with the message, which can quote multiline payload text.
  const header = String(error);
  const trace = error.stack.startsWith(header) ? error.stack.slice(header.length) : error.stack;
  const frames = trace.split("\n").filter((line) => /^\s+at /.test(line));
  return (
    frames.some((frame) => NEXT_RUNTIME_FRAME.test(frame)) &&
    !frames.some((frame) => APP_BUILD_FRAME.test(frame))
  );
}
