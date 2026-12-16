export function assertChatEventIndex(eventIndex: unknown): asserts eventIndex is number {
  if (
    typeof eventIndex !== "number" ||
    !Number.isSafeInteger(eventIndex) ||
    eventIndex < 0
  ) {
    throw new Error("Event index must be a non-negative integer.");
  }
}
