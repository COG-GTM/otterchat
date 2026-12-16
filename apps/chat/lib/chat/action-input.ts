import type { HandleMessageStreamEvent, SessionState } from "eve/client";
import { z } from "zod";

const isPlainObject = (value: unknown) =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export const chatIdInput = z.string().min(1);
const chatId = chatIdInput;
const message = z.string();
const event = z.custom<HandleMessageStreamEvent>(isPlainObject);
const session = z.custom<SessionState>(isPlainObject);

export const createChatInput = z
  .object({ pendingUserMessage: message.optional() })
  .optional();

export const markChatPendingMessageInput = z.object({ chatId, message });

export const appendChatEventInput = z.object({
  chatId,
  event,
  eventIndex: z.number().int().nonnegative().max(2_147_483_647),
});

export const saveChatSessionStateInput = z.object({ chatId, session });

export const chatSnapshotInput = z.object({
  chatId,
  events: z.array(event),
  session,
});

export const INVALID_CHAT_ACTION_INPUT = "Invalid request.";

export function parseChatActionInput<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);

  if (!result.success) {
    throw new Error(INVALID_CHAT_ACTION_INPUT);
  }

  return result.data;
}
