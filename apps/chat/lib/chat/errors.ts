import type { ErrorEvent, EventHint } from "@sentry/nextjs";

// Thrown when a chat id does not exist or belongs to another user. This is an
// expected rejection of a bad request, not a server fault.
export class ChatNotFoundError extends Error {
  constructor() {
    super("Chat not found.");
    this.name = "ChatNotFoundError";
  }
}

export function dropExpectedErrors(event: ErrorEvent, hint: EventHint): ErrorEvent | null {
  const error = hint.originalException;
  return error instanceof Error && error.name === "ChatNotFoundError" ? null : event;
}
