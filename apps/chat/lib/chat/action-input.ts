// Server actions are public POST endpoints, so their arguments are untrusted
// client input and must be checked before they reach the database.

export class InvalidChatActionInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvalidChatActionInputError";
  }
}

const NUL_CHARACTER = "\u0000";

export function parseActionInput(value: unknown): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new InvalidChatActionInputError("Invalid request.");
  }

  return value as Record<string, unknown>;
}

export function parseChatId(value: unknown): string {
  if (typeof value !== "string" || value.length === 0 || value.includes(NUL_CHARACTER)) {
    throw new InvalidChatActionInputError("Invalid chat id.");
  }

  return value;
}

export function parseChatMessage(value: unknown): string {
  if (typeof value !== "string" || value.includes(NUL_CHARACTER)) {
    throw new InvalidChatActionInputError("Invalid message.");
  }

  return value;
}

// Postgres jsonb rejects NUL characters, so they are refused up front.
export function parseJsonObject<T>(value: unknown, label: string): T {
  if (
    typeof value !== "object" ||
    value === null ||
    Array.isArray(value) ||
    JSON.stringify(value).includes("\\u0000")
  ) {
    throw new InvalidChatActionInputError(`Invalid ${label}.`);
  }

  return value as T;
}

export function parseJsonObjectList<T>(value: unknown, label: string): T[] {
  if (!Array.isArray(value)) {
    throw new InvalidChatActionInputError(`Invalid ${label}.`);
  }

  return value.map((item) => parseJsonObject<T>(item, label));
}

export function parseEventIndex(value: unknown): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) {
    throw new InvalidChatActionInputError("Invalid event index.");
  }

  return value;
}
