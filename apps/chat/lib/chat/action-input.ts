import type { HandleMessageStreamEvent, SessionState } from "eve/client";

export const INVALID_CHAT_PAYLOAD = "Invalid chat payload.";

type JsonObject = Record<string, unknown>;

// Server actions decode React Flight replies, which can carry circular references, shared
// references that expand exponentially when serialized, and values JSON.stringify rejects;
// drizzle jsonb columns would throw or stall on them mid-write.
const MAX_JSON_NODES = 200_000;

type WalkState = { ancestors: Set<object>; remainingNodes: number };

function isJsonSerializable(value: unknown, state: WalkState): boolean {
  if (typeof value === "bigint" || typeof value === "symbol" || typeof value === "function") {
    return false;
  }

  if (value === null || typeof value !== "object") {
    return true;
  }

  state.remainingNodes -= 1;

  if (state.remainingNodes < 0 || state.ancestors.has(value)) {
    return false;
  }

  state.ancestors.add(value);
  const children = Array.isArray(value) ? value : Object.values(value);
  const serializable = children.every((child) => isJsonSerializable(child, state));
  state.ancestors.delete(value);

  return serializable;
}

function readJsonObject(value: unknown, state: WalkState): JsonObject {
  if (
    value === null ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    !isJsonSerializable(value, state)
  ) {
    throw new Error(INVALID_CHAT_PAYLOAD);
  }

  return value as JsonObject;
}

function readInput(value: unknown): JsonObject {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new Error(INVALID_CHAT_PAYLOAD);
  }

  return value as JsonObject;
}

export function parseChatId(value: unknown): string {
  if (typeof value !== "string" || value.length === 0) {
    throw new Error(INVALID_CHAT_PAYLOAD);
  }

  return value;
}

function parseEvents(value: unknown, state: WalkState): HandleMessageStreamEvent[] {
  if (!Array.isArray(value)) {
    throw new Error(INVALID_CHAT_PAYLOAD);
  }

  return value.map((event) => readJsonObject(event, state) as unknown as HandleMessageStreamEvent);
}

export function parseCreateChatInput(value: unknown): { pendingUserMessage?: string } {
  if (value === undefined || value === null) {
    return {};
  }

  const { pendingUserMessage } = readInput(value);

  if (pendingUserMessage !== undefined && typeof pendingUserMessage !== "string") {
    throw new Error(INVALID_CHAT_PAYLOAD);
  }

  return { pendingUserMessage };
}

export function parsePendingMessageInput(value: unknown) {
  const input = readInput(value);

  if (typeof input.message !== "string") {
    throw new Error(INVALID_CHAT_PAYLOAD);
  }

  return { chatId: parseChatId(input.chatId), message: input.message };
}

export function parseAppendChatEventInput(value: unknown) {
  const input = readInput(value);
  const { eventIndex } = input;

  if (typeof eventIndex !== "number" || !Number.isSafeInteger(eventIndex) || eventIndex < 0) {
    throw new Error(INVALID_CHAT_PAYLOAD);
  }

  return {
    chatId: parseChatId(input.chatId),
    event: readJsonObject(input.event, { ancestors: new Set(), remainingNodes: MAX_JSON_NODES }) as unknown as HandleMessageStreamEvent,
    eventIndex,
  };
}

export function parseChatSessionInput(value: unknown) {
  const input = readInput(value);

  return {
    chatId: parseChatId(input.chatId),
    session: readJsonObject(input.session, { ancestors: new Set(), remainingNodes: MAX_JSON_NODES }) as unknown as SessionState,
  };
}

export function parseChatSnapshotInput(value: unknown) {
  const input = readInput(value);
  const state: WalkState = { ancestors: new Set(), remainingNodes: MAX_JSON_NODES };

  return {
    chatId: parseChatId(input.chatId),
    events: parseEvents(input.events, state),
    session: readJsonObject(input.session, state) as unknown as SessionState,
  };
}
