import type { HandleMessageStreamEvent, SessionState } from "eve/client";

export function assertChatId(value: unknown): asserts value is string {
  if (typeof value !== "string" || value.length === 0) {
    throw new Error("Invalid chat id.");
  }
}

export function assertChatEvent(value: unknown): asserts value is HandleMessageStreamEvent {
  if (!isRecord(value) || typeof value.type !== "string") {
    throw new Error("Invalid chat event.");
  }
}

export function assertChatEvents(
  value: unknown,
): asserts value is readonly HandleMessageStreamEvent[] {
  if (!Array.isArray(value)) {
    throw new Error("Chat events must be an array.");
  }

  value.forEach(assertChatEvent);
}

export function assertChatEventIndex(value: unknown): asserts value is number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0) {
    throw new Error("Invalid chat event index.");
  }
}

export function assertChatSession(value: unknown): asserts value is SessionState {
  if (!isRecord(value)) {
    throw new Error("Invalid chat session.");
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
