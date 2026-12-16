export const MAX_CHAT_MESSAGE_CHARS = 8000;
export const INVALID_CHAT_MESSAGE_ERROR = "Invalid message.";

export function getChatMessageLength(message: string) {
  return Array.from(message).length;
}

export function getChatMessageLengthError(message: string) {
  if (getChatMessageLength(message.trim()) <= MAX_CHAT_MESSAGE_CHARS) {
    return null;
  }

  return `Messages must be ${MAX_CHAT_MESSAGE_CHARS.toLocaleString()} characters or fewer.`;
}

export function assertChatMessageLength(message: unknown): asserts message is string {
  if (typeof message !== "string") {
    throw new Error(INVALID_CHAT_MESSAGE_ERROR);
  }

  const error = getChatMessageLengthError(message);

  if (error) {
    throw new Error(error);
  }
}

export function assertOptionalChatMessage(message: unknown): string | undefined {
  if (message === undefined || message === null) {
    return undefined;
  }

  assertChatMessageLength(message);
  return message;
}
