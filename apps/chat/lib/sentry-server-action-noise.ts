import type { ErrorEvent } from "@sentry/nextjs";

// Errors React's Server Action reply decoder throws when a request body is a
// malformed or hostile Flight payload (e.g. scanners probing React2Shell-style
// deserialization). The decoder rejects them before any app code runs.
const FLIGHT_REPLY_DECODE_REJECTIONS = new Set([
  "Cannot have cyclic thenables.",
  "Invalid forward reference.",
  "Invalid reference.",
  "Invalid data for bytes stream.",
  "Invalid Map initializer.",
  "Invalid Set initializer.",
  "Invalid Iterator initializer.",
  "Already initialized Map.",
  "Already initialized Set.",
  "Already initialized Iterator.",
  "Already initialized stream.",
  "Already initialized typed array.",
]);

export function isServerActionDecodeRejection(event: ErrorEvent): boolean {
  const exception = event.exception?.values?.at(-1);
  return (
    event.contexts?.nextjs?.route_type === "action" &&
    exception?.type === "Error" &&
    exception.mechanism?.type === "auto.function.nextjs.on_request_error" &&
    FLIGHT_REPLY_DECODE_REJECTIONS.has(exception.value ?? "")
  );
}
