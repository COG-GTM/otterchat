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

export function parseOptionalChatMessage(value: unknown, field: string): string | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }

  return parseChatMessage(value, field);
}

export function parseChatMessage(value: unknown, field: string): string {
  if (typeof value !== "string") {
    throw new Error(`${field} must be a string.`);
  }

  assertChatMessageLength(value);

  return value;
}
