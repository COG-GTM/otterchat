// chat_event.event_index is a Postgres `integer` (int4).
export const MAX_CHAT_EVENT_INDEX = 2_147_483_647;

export function assertChatEventIndex(eventIndex: unknown): asserts eventIndex is number {
  if (
    typeof eventIndex !== "number" ||
    !Number.isInteger(eventIndex) ||
    eventIndex < 0 ||
    eventIndex > MAX_CHAT_EVENT_INDEX
  ) {
    throw new Error("Event index must be a non-negative integer.");
  }
}
