import type { ErrorEvent, StackFrame } from "@sentry/nextjs";

// Forged `Next-Action` POSTs (e.g. React2Shell-style RSC deserialization probes) are rejected by
// Next/React before any app code runs, but `onRequestError` still reports each rejection as an
// unhandled error. These are Next's action-lookup errors and React's reply-decoder errors.
const FRAMEWORK_REJECTION_MESSAGES = [
  /^Failed to find Server Action\b/,
  /^The Server Reference ID did not match the expected format\./,
  /^Invalid Server Actions request\.$/,
  /^Cannot have cyclic thenables\.$/,
  /^Invalid forward reference\.$/,
  /nextjs\.org\/docs\/messages\/failed-to-find-server-action/,
];

// Generic JS errors that malformed payloads trigger inside the decoder. These are only treated as
// probe noise when no stack frame comes from app code, so the same error thrown by a real server
// action in app/actions/* is still reported.
const DECODER_RUNTIME_ERRORS: ReadonlyArray<[type: string, message: RegExp]> = [
  ["TypeError", /^CreateListFromArrayLike called on non-object$/],
  ["TypeError", /^Cannot read properties of (?:null|undefined) \(reading '[^']*'\)$/],
  ["SyntaxError", /is not valid JSON$/],
];

function isFrameworkFrame({ filename = "" }: StackFrame): boolean {
  return (
    filename.includes("/node_modules/") ||
    filename.startsWith("node:") ||
    filename === "<anonymous>" ||
    filename.endsWith("___next_launcher.cjs")
  );
}

export function isServerActionProbeEvent(event: ErrorEvent): boolean {
  if (event.contexts?.nextjs?.route_type !== "action") return false;

  // Sentry lists linked `cause` errors first and the thrown error last; only the thrown error
  // decides, so an app error caused by a framework-looking error is still reported.
  const thrown = event.exception?.values?.at(-1);
  const value = thrown?.value;
  if (!value) return false;
  if (FRAMEWORK_REJECTION_MESSAGES.some((pattern) => pattern.test(value))) return true;

  const frames = thrown.stacktrace?.frames ?? [];
  return (
    frames.length > 0 &&
    frames.every(isFrameworkFrame) &&
    DECODER_RUNTIME_ERRORS.some(([errorType, pattern]) => thrown.type === errorType && pattern.test(value))
  );
}

export function dropServerActionProbeEvents(event: ErrorEvent): ErrorEvent | null {
  return isServerActionProbeEvent(event) ? null : event;
}
