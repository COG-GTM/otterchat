import type { HandleMessageStreamEvent, SessionState } from "eve/client";
import { z } from "zod";

export const INVALID_ACTION_INPUT_ERROR = "Invalid request.";

function plainObject<T>() {
  return z.custom<T>(
    (value) => typeof value === "object" && value !== null && !Array.isArray(value),
  );
}

const chatId = z.string().min(1);
const event = plainObject<HandleMessageStreamEvent>();
const events = z.array(event);
const session = plainObject<SessionState>();

export const actionInputSchemas = {
  appendChatEvent: z.object({
    chatId,
    event,
    eventIndex: z.number().int().nonnegative(),
  }),
  chatId,
  chatSnapshot: z.object({ chatId, events, session }),
  claimAnonChat: z.object({ events, session, title: z.string() }),
  createChat: z.object({ pendingUserMessage: z.string().optional() }).optional(),
  markChatPendingMessage: z.object({ chatId, message: z.string() }),
  saveChatSessionState: z.object({ chatId, session }),
};

export function parseActionInput<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);

  if (!result.success) {
    throw new Error(INVALID_ACTION_INPUT_ERROR);
  }

  return result.data;
}
