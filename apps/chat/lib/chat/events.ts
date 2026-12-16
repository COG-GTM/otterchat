import type { HandleMessageStreamEvent } from "eve/client";

const MAX_POSTGRES_INT = 2_147_483_647;

export interface AppendChatEventInput {
  readonly chatId: string;
  readonly event: HandleMessageStreamEvent;
  readonly eventIndex: number;
}

export function isChatTurnSettledEvent(event: HandleMessageStreamEvent) {
  return (
    event.type === "authorization.required" ||
    event.type === "session.completed" ||
    event.type === "session.failed" ||
    event.type === "session.waiting"
  );
}

export function parseAppendChatEventInput(input: unknown): AppendChatEventInput {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    throw new Error("Invalid chat event.");
  }

  const { chatId, event, eventIndex } = input as Record<string, unknown>;

  if (typeof chatId !== "string" || chatId.trim().length === 0) {
    throw new Error("Invalid chat event.");
  }

  if (typeof event !== "object" || event === null || Array.isArray(event)) {
    throw new Error("Invalid chat event.");
  }

  if (
    typeof eventIndex !== "number" ||
    !Number.isInteger(eventIndex) ||
    eventIndex < 0 ||
    eventIndex > MAX_POSTGRES_INT
  ) {
    throw new Error("Invalid chat event.");
  }

  return {
    chatId,
    event: event as HandleMessageStreamEvent,
    eventIndex,
  };
}
