export const MAX_CHAT_MESSAGE_CHARS = 8000;

export function getChatMessageLength(message: string) {
  return Array.from(message).length;
}

export function getChatMessageLengthError(message: string) {
  if (getChatMessageLength(message.trim()) <= MAX_CHAT_MESSAGE_CHARS) {
    return null;
  }

  return `Messages must be ${MAX_CHAT_MESSAGE_CHARS.toLocaleString()} characters or fewer.`;
}

export function assertChatMessageLength(message: string) {
  const error = getChatMessageLengthError(message);

  if (error) {
    throw new Error(error);
  }
}

export const INVALID_CHAT_MESSAGE_ERROR = "Message must be text.";

export function assertValidChatMessage(message: unknown): asserts message is string {
  if (typeof message !== "string") {
    throw new Error(INVALID_CHAT_MESSAGE_ERROR);
  }

  assertChatMessageLength(message);
}

export function assertValidOptionalChatMessage(
  message: unknown,
): asserts message is string | undefined {
  if (message !== undefined) {
    assertValidChatMessage(message);
  }
}
