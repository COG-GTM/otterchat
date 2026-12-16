import type { HandleMessageStreamEvent, SessionState } from "eve/client";
import { z } from "zod";

const streamEventSchema = z.looseObject({ type: z.string() });

const chatSnapshotInputSchema = z.object({
  chatId: z.string().min(1),
  events: z
    .array(z.unknown())
    .refine((events) => events.every((event) => streamEventSchema.safeParse(event).success)),
  session: z.looseObject({}),
});

export type ChatSnapshotInput = {
  readonly chatId: string;
  readonly events: readonly HandleMessageStreamEvent[];
  readonly session: SessionState;
};

export function parseChatSnapshotInput(input: unknown): ChatSnapshotInput {
  const result = chatSnapshotInputSchema.safeParse(input);

  if (!result.success) {
    throw new Error("Invalid chat snapshot.");
  }

  return result.data as unknown as ChatSnapshotInput;
}
