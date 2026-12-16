export const MAX_CHAT_MESSAGE_CHARS = 8000;

export const CHAT_MESSAGE_TYPE_ERROR = "Messages must be text.";

export function getChatMessageLength(message: string) {
  return Array.from(message).length;
}

export function getChatMessageLengthError(message: unknown) {
  // Server actions receive untrusted input; React temporary client references
  // are Proxies (typeof "function") that throw on any property access.
  if (typeof message !== "string") {
    return CHAT_MESSAGE_TYPE_ERROR;
  }

  if (getChatMessageLength(message.trim()) <= MAX_CHAT_MESSAGE_CHARS) {
    return null;
  }

  return `Messages must be ${MAX_CHAT_MESSAGE_CHARS.toLocaleString()} characters or fewer.`;
}

export function assertChatMessageLength(message: unknown): asserts message is string {
  const error = getChatMessageLengthError(message);

  if (error) {
    throw new Error(error);
  }
}

export function assertOptionalChatMessageLength(
  message: unknown,
): asserts message is string | undefined {
  if (message !== undefined) {
    assertChatMessageLength(message);
  }
}
