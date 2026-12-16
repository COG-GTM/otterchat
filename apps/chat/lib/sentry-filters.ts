import type { ErrorEvent } from "@sentry/nextjs";

// React's Flight reply decoder throws this when a server-action payload references a part
// that was never sent. React's own client never encodes such payloads; they come from
// crafted requests (e.g. CVE-2025-55182 "React2Shell" probes), which React already rejects.
const MALFORMED_ACTION_PAYLOAD_MESSAGES = new Set(["Invalid forward reference."]);

export function isMalformedActionPayloadEvent(event: ErrorEvent): boolean {
  if (event.contexts?.nextjs?.route_type !== "action") return false;

  return (
    event.exception?.values?.some(
      (exception) =>
        exception.value !== undefined && MALFORMED_ACTION_PAYLOAD_MESSAGES.has(exception.value),
    ) ?? false
  );
}
