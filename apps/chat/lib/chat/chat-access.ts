export type ChatNotFoundResult = {
  readonly ok: false;
  readonly error: "not_found";
};

export const CHAT_NOT_FOUND_MESSAGE = "Chat not found.";

// Server actions called with a chat id the viewer doesn't own (or that no
// longer exists) are an expected rejection, so return a result instead of
// throwing an unhandled 500 that reaches Sentry.
export const CHAT_NOT_FOUND_RESULT: ChatNotFoundResult = { ok: false, error: "not_found" };

export function isChatNotFoundResult(value: unknown): value is ChatNotFoundResult {
  return (
    typeof value === "object" &&
    value !== null &&
    (value as { ok?: unknown }).ok === false &&
    (value as { error?: unknown }).error === "not_found"
  );
}

// Client-side: keep callers' existing error handling by rejecting locally.
export function unwrapChatResult<T>(result: T | ChatNotFoundResult): T {
  if (isChatNotFoundResult(result)) {
    throw new Error(CHAT_NOT_FOUND_MESSAGE);
  }

  return result;
}
