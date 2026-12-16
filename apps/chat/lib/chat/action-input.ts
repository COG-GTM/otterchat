export function assertChatEventsInput(input: unknown): void {
  const { chatId, events } = (input ?? {}) as { chatId?: unknown; events?: unknown };

  if (typeof chatId !== "string" || chatId.length === 0) {
    throw new Error("Invalid chat id.");
  }

  if (!Array.isArray(events)) {
    throw new Error("Invalid chat events.");
  }
}
