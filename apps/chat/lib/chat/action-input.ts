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

// Postgres jsonb rejects NUL characters, so they are refused up front. The walk
// visits each object once, so shared references in the decoded action
// arguments cannot multiply the work.
function containsNul(root: object): boolean {
  const seen = new WeakSet<object>();
  const pending: unknown[] = [root];

  while (pending.length > 0) {
    const value = pending.pop();
    if (typeof value === "string") {
      if (value.includes(NUL_CHARACTER)) return true;
    } else if (typeof value === "object" && value !== null && !seen.has(value)) {
      seen.add(value);
      for (const [key, item] of Object.entries(value)) {
        if (key.includes(NUL_CHARACTER)) return true;
        pending.push(item);
      }
    }
  }

  return false;
}

export function parseJsonObject<T>(value: unknown, label: string): T {
  if (typeof value !== "object" || value === null || Array.isArray(value) || containsNul(value)) {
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
