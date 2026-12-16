// Input the server rejects on purpose (the UI validates the same limits
// first) is not a crash, so it should not page the Sentry project.
const EXPECTED_ERROR_NAMES = new Set(["ChatMessageTooLongError"]);

export function dropExpectedErrors<T>(
  event: T,
  hint: { readonly originalException?: unknown },
): T | null {
  const error = hint.originalException;

  return error instanceof Error && EXPECTED_ERROR_NAMES.has(error.name) ? null : event;
}
