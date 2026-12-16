import { z } from "zod";

export const INVALID_REQUEST_MESSAGE = "Invalid request.";

const createChatInputSchema = z
  .object({ pendingUserMessage: z.string().optional() })
  .optional();

const pendingMessageInputSchema = z.object({
  chatId: z.string().min(1),
  message: z.string(),
});

// Server actions are public endpoints: callers can send any React Flight value,
// including temporary client references whose property getters throw.
function parseActionInput<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);

  if (!result.success) {
    throw new Error(INVALID_REQUEST_MESSAGE);
  }

  return result.data;
}

export function parseCreateChatInput(input: unknown) {
  return parseActionInput(createChatInputSchema, input);
}

export function parsePendingMessageInput(input: unknown) {
  return parseActionInput(pendingMessageInputSchema, input);
}
