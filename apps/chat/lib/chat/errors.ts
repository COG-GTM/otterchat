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

export type DroppedChatErrorAttributes = {
  readonly transaction?: string;
  readonly requestPath?: string;
  readonly operation?: string;
};

// Keeps ChatNotFoundError out of Sentry issues/alerts, but hands each drop to
// `reportDropped` so repeated access to unowned chats stays visible (as a log).
export function dropExpectedChatErrors(
  event: ErrorEvent,
  hint: EventHint,
  reportDropped?: (attributes: DroppedChatErrorAttributes) => void,
): ErrorEvent | null {
  const isChatNotFound =
    hint.originalException instanceof ChatNotFoundError ||
    event.exception?.values?.some((value) => value.type === CHAT_NOT_FOUND_ERROR_NAME);

  if (!isChatNotFound) return event;

  const requestPath = event.contexts?.nextjs?.request_path;
  reportDropped?.({
    transaction: event.transaction,
    requestPath: typeof requestPath === "string" ? requestPath.split("?")[0] : undefined,
    // Innermost frame is the throwing query (e.g. markChatPendingMessage, saveChatSnapshot).
    operation: event.exception?.values?.at(-1)?.stacktrace?.frames?.at(-1)?.function,
  });
  return null;
}
