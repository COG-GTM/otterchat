import type { HandleMessageStreamEvent } from "eve/client";
import { z } from "zod";

const appendChatEventInputSchema = z.object({
  chatId: z.string().min(1),
  event: z.looseObject({ type: z.string().min(1) }),
  eventIndex: z.number().int().nonnegative().max(2_147_483_647),
});

export type AppendChatEventInput = {
  readonly chatId: string;
  readonly event: HandleMessageStreamEvent;
  readonly eventIndex: number;
};

export function parseAppendChatEventInput(input: unknown): AppendChatEventInput {
  const result = appendChatEventInputSchema.safeParse(input);

  if (!result.success) {
    throw new Error("Invalid chat event.");
  }

  return result.data as unknown as AppendChatEventInput;
}
