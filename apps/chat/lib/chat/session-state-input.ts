import type { SessionState } from "eve/client";
import { z } from "zod";

export const INVALID_SESSION_STATE_ERROR = "Invalid session state.";

const sessionStateInputSchema = z.object({
  chatId: z.string().min(1),
  session: z.looseObject({
    continuationToken: z.string().optional(),
    sessionId: z.string().optional(),
    streamIndex: z.number().int().nonnegative(),
  }),
});

export type SessionStateInput = {
  readonly chatId: string;
  readonly session: SessionState;
};

export function parseSessionStateInput(input: unknown): SessionStateInput {
  const result = sessionStateInputSchema.safeParse(input);

  if (!result.success) {
    throw new Error(INVALID_SESSION_STATE_ERROR);
  }

  return result.data;
}
