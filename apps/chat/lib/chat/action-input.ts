import type { HandleMessageStreamEvent, SessionState } from "eve/client";
import { z } from "zod";

export const INVALID_REQUEST_MESSAGE = "Invalid request.";

const chatIdSchema = z.string().min(1);
const eventSchema = z.looseObject({});
const sessionSchema = z.looseObject({});

const createChatInputSchema = z
  .object({ pendingUserMessage: z.string().optional() })
  .optional();

const chatEventsInputSchema = z.object({
  chatId: chatIdSchema,
  // Entries are not checked: stored history (e.g. claimed anonymous chats) is
  // resent as-is, and per-entry checks would cost work on unauthenticated calls.
  events: z.array(z.unknown()),
  session: sessionSchema,
});

const pendingMessageInputSchema = z.object({
  chatId: chatIdSchema,
  message: z.string(),
});

const appendChatEventInputSchema = z.object({
  chatId: chatIdSchema,
  event: eventSchema,
  eventIndex: z.number().int().nonnegative(),
});

const chatSessionInputSchema = z.object({
  chatId: chatIdSchema,
  session: sessionSchema,
});

// Server actions are public POST endpoints, so their arguments are untrusted
// regardless of the TypeScript signature. Callers get the original value back.
function parse<T>(schema: z.ZodType, input: unknown): T {
  if (!schema.safeParse(input).success) {
    throw new Error(INVALID_REQUEST_MESSAGE);
  }

  return input as T;
}

export function parseCreateChatInput(input: unknown) {
  return parse<{ readonly pendingUserMessage?: string } | undefined>(
    createChatInputSchema,
    input,
  );
}

export function parseChatEventsInput(input: unknown) {
  return parse<{
    readonly chatId: string;
    readonly events: readonly HandleMessageStreamEvent[];
    readonly session: SessionState;
  }>(chatEventsInputSchema, input);
}

export function parsePendingMessageInput(input: unknown) {
  return parse<{ readonly chatId: string; readonly message: string }>(
    pendingMessageInputSchema,
    input,
  );
}

export function parseAppendChatEventInput(input: unknown) {
  return parse<{
    readonly chatId: string;
    readonly event: HandleMessageStreamEvent;
    readonly eventIndex: number;
  }>(appendChatEventInputSchema, input);
}

export function parseChatSessionInput(input: unknown) {
  return parse<{ readonly chatId: string; readonly session: SessionState }>(
    chatSessionInputSchema,
    input,
  );
}

export function parseChatId(chatId: unknown) {
  return parse<string>(chatIdSchema, chatId);
}
