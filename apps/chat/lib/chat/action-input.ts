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

// Postgres jsonb cannot store NUL characters, BigInts or cycles, and binary data
// is never valid chat state. Drizzle's JSON.stringify would only catch them after
// earlier writes in the same save had run, so they are refused up front. Each
// object is expanded once, so shared references in the decoded action arguments
// cannot multiply the work.
function isStorableJson(root: object): boolean {
  const open = new WeakSet<object>();
  const finished = new WeakSet<object>();
  const pending: Array<{ value: unknown; exit?: boolean }> = [{ value: root }];

  while (pending.length > 0) {
    const { value, exit } = pending.pop()!;
    if (typeof value === "string") {
      if (value.includes(NUL_CHARACTER)) return false;
    } else if (typeof value === "bigint" || ArrayBuffer.isView(value) || value instanceof ArrayBuffer) {
      return false;
    } else if (typeof value === "object" && value !== null) {
      if (exit) {
        open.delete(value);
        finished.add(value);
      } else if (open.has(value)) {
        return false;
      } else if (!finished.has(value)) {
        open.add(value);
        pending.push({ value, exit: true });
        for (const [key, item] of Object.entries(value)) {
          if (key.includes(NUL_CHARACTER)) return false;
          pending.push({ value: item });
        }
      }
    }
  }

  return true;
}

export function parseJsonObject<T>(value: unknown, label: string): T {
  if (typeof value !== "object" || value === null || Array.isArray(value) || !isStorableJson(value)) {
    throw new InvalidChatActionInputError(`Invalid ${label}.`);
  }

  return value as T;
}

// The whole list is walked once, so objects shared between items are checked once.
export function parseJsonObjectList<T>(value: unknown, label: string): T[] {
  if (
    !Array.isArray(value) ||
    !value.every((item) => typeof item === "object" && item !== null && !Array.isArray(item)) ||
    !isStorableJson(value)
  ) {
    throw new InvalidChatActionInputError(`Invalid ${label}.`);
  }

  return value as T[];
}

// chat_event.event_index is a Postgres integer column.
const MAX_EVENT_INDEX = 2_147_483_647;

export function parseEventIndex(value: unknown): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0 || value > MAX_EVENT_INDEX) {
    throw new InvalidChatActionInputError("Invalid event index.");
  }

  return value;
}
