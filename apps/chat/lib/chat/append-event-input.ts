import type { HandleMessageStreamEvent } from "eve/client";
import { z } from "zod";

const appendChatEventInputSchema = z.object({
  chatId: z.string().min(1),
  event: z.custom<HandleMessageStreamEvent>(
    (value) => typeof value === "object" && value !== null && !Array.isArray(value),
  ),
  eventIndex: z.number().int().nonnegative().max(2_147_483_647),
});

export type AppendChatEventInput = z.infer<typeof appendChatEventInputSchema>;

export function parseAppendChatEventInput(input: unknown): AppendChatEventInput {
  const result = appendChatEventInputSchema.safeParse(input);

  if (!result.success) {
    throw new Error("Invalid chat event: expected { chatId, event, eventIndex }.");
  }

  return result.data;
}
