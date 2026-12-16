import type { HandleMessageStreamEvent, SessionState } from "eve/client";
import { z } from "zod";

export const CLAIM_MAX_EVENTS = 2_000;

// Server actions are public POST endpoints, so the payload is untrusted even
// though the typed client only ever sends arrays and objects here.
const claimAnonChatInputSchema = z.object({
  events: z.array(z.record(z.string(), z.unknown())),
  session: z.record(z.string(), z.unknown()),
  title: z.string(),
});

export type ClaimAnonChatInput = {
  readonly events: readonly HandleMessageStreamEvent[];
  readonly session: SessionState;
  readonly title: string;
};

export function parseClaimAnonChatInput(input: unknown): ClaimAnonChatInput {
  const events = (input as { readonly events?: unknown } | null)?.events;

  // Check the cap before parsing so oversized payloads aren't walked entry by entry.
  if (Array.isArray(events) && events.length > CLAIM_MAX_EVENTS) {
    throw new Error("Chat is too large to claim.");
  }

  const result = claimAnonChatInputSchema.safeParse(input);

  if (!result.success) {
    throw new Error("Invalid chat payload.");
  }

  return result.data as unknown as ClaimAnonChatInput;
}
