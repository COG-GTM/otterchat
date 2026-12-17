import type { Instrumentation } from "next";

// Errors React's server-action reply decoder (decodeReply) throws when a
// crafted or truncated payload is rejected before any action code runs.
const REACT_REPLY_DECODER_REJECTIONS = new Set([
  "Cannot have cyclic thenables.",
  "Invalid forward reference.",
  "Invalid reference.",
  "Referenced Blob is not a Blob.",
  "Connection closed.",
  "Reply finished with incomplete file part.",
  "Invalid data for bytes stream.",
  "Already initialized stream.",
  "Already initialized typed array.",
  "Already initialized Map.",
  "Already initialized Set.",
  "Already initialized Iterator.",
  "Invalid Map initializer.",
  "Invalid Set initializer.",
  "Invalid Iterator initializer.",
]);

type RequestErrorContext = Parameters<Instrumentation.onRequestError>[2];

export function isActionDecodeRejection(
  error: unknown,
  context: Pick<RequestErrorContext, "routeType">,
): boolean {
  return (
    context.routeType === "action" &&
    error instanceof Error &&
    REACT_REPLY_DECODER_REJECTIONS.has(error.message)
  );
}

export function skipActionDecodeRejections(
  onRequestError: Instrumentation.onRequestError,
): Instrumentation.onRequestError {
  return (error, request, context) => {
    if (isActionDecodeRejection(error, context)) return;
    return onRequestError(error, request, context);
  };
}
