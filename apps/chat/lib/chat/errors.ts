import type { ErrorEvent, EventHint } from "@sentry/nextjs";

export const CHAT_NOT_FOUND_ERROR_NAME = "ChatNotFoundError";

// Thrown when a chat id doesn't exist or isn't owned by the viewer. This is an
// expected client error (stale tab, deleted chat, guessed id), not a server fault.
export class ChatNotFoundError extends Error {
  constructor() {
    super("Chat not found.");
    this.name = CHAT_NOT_FOUND_ERROR_NAME;
  }
}

export function dropExpectedChatErrors(
  event: ErrorEvent,
  hint: EventHint,
): ErrorEvent | null {
  if (hint.originalException instanceof ChatNotFoundError) return null;
  const isChatNotFound = event.exception?.values?.some(
    (value) => value.type === CHAT_NOT_FOUND_ERROR_NAME,
  );
  return isChatNotFound ? null : event;
}
