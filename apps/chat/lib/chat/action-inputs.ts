import type { HandleMessageStreamEvent, SessionState } from "eve/client";
import { z } from "zod";

const objectSchema = z.record(z.string(), z.unknown());
const eventSchema = objectSchema as unknown as z.ZodType<HandleMessageStreamEvent>;
const sessionSchema = objectSchema as unknown as z.ZodType<SessionState>;

export const INVALID_ACTION_INPUT_ERROR = "Invalid request.";

export const chatIdSchema = z.string().min(1);

export const createChatInputSchema = z
  .object({ pendingUserMessage: z.string().optional() })
  .optional();

export const chatEventsInputSchema = z.object({
  chatId: chatIdSchema,
  events: z.array(eventSchema),
  session: sessionSchema,
});

export const chatEventInputSchema = z.object({
  chatId: chatIdSchema,
  event: eventSchema,
  eventIndex: z.int().nonnegative(),
});

export const chatMessageInputSchema = z.object({
  chatId: chatIdSchema,
  message: z.string(),
});

export const chatSessionInputSchema = z.object({
  chatId: chatIdSchema,
  session: sessionSchema,
});

export function parseActionInput<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);

  if (!result.success) {
    throw new Error(INVALID_ACTION_INPUT_ERROR);
  }

  return result.data;
}
