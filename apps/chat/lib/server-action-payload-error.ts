const APP_BUILD_FRAME = /[\\/]\.next[\\/]/;
const NEXT_RUNTIME_FRAME = /[\\/]next[\\/]dist[\\/]compiled[\\/]/;

// Next decodes a server action's arguments with React's Flight reply parser
// before the action runs. Malformed payloads (e.g. scanners posting a valid
// `Next-Action` id with a crafted body) throw inside that parser, so the stack
// has Next runtime frames and no frames from the app's own build output.
// Errors Next raises on purpose carry a `__NEXT_ERROR_CODE` (e.g. the 413 body
// size limit, the CSRF origin check) and stay reported as errors; React's
// decoder errors don't have one.
export function isMalformedServerActionPayloadError(
  error: unknown,
  routeType: string,
): boolean {
  if (
    routeType !== "action" ||
    !(error instanceof Error) ||
    !error.stack ||
    "__NEXT_ERROR_CODE" in error
  ) {
    return false;
  }

  const frames = error.stack.split("\n").filter((line) => /^\s+at /.test(line));
  return (
    frames.some((frame) => NEXT_RUNTIME_FRAME.test(frame)) &&
    !frames.some((frame) => APP_BUILD_FRAME.test(frame))
  );
}
