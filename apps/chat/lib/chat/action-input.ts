import type { HandleMessageStreamEvent, SessionState } from "eve/client";
import { z } from "zod";

// Server actions are public POST endpoints, so their arguments must be checked at runtime.
const chatId = z.string().min(1);
const objectValue = (value: unknown) =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const event = z.custom<HandleMessageStreamEvent>(objectValue);
const session = z.custom<SessionState>(objectValue);

export const createChatInputSchema = z
  .object({ pendingUserMessage: z.string().optional() })
  .optional();

export const markChatPendingMessageInputSchema = z.object({
  chatId,
  message: z.string(),
});

export const chatIdInputSchema = chatId;

export const chatSnapshotInputSchema = z.object({
  chatId,
  events: z.array(event),
  session,
});

// chat_event.event_index is a Postgres integer column.
const MAX_EVENT_INDEX = 2_147_483_647;

export const appendChatEventInputSchema = z.object({
  chatId,
  event,
  eventIndex: z.number().int().nonnegative().max(MAX_EVENT_INDEX),
});

export const chatSessionStateInputSchema = z.object({
  chatId,
  session,
});

export function parseChatActionInput<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);

  if (!result.success) {
    throw new Error("Invalid request.");
  }

  return result.data;
}
