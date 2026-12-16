import type { HandleMessageStreamEvent, SessionState } from "eve/client";

export const CLAIM_MAX_EVENTS = 2_000;

export type ClaimAnonChatInput = {
  readonly events: readonly HandleMessageStreamEvent[];
  readonly session: SessionState;
  readonly title: string;
};

export function parseClaimAnonChatInput(input: unknown): ClaimAnonChatInput {
  if (typeof input !== "object" || input === null) {
    throw new Error("Invalid chat data.");
  }

  const { events, session, title } = input as Record<string, unknown>;

  if (
    !Array.isArray(events) ||
    typeof title !== "string" ||
    typeof session !== "object" ||
    session === null ||
    Array.isArray(session)
  ) {
    throw new Error("Invalid chat data.");
  }

  if (events.length > CLAIM_MAX_EVENTS) {
    throw new Error("Chat is too large to claim.");
  }

  return {
    events: events as HandleMessageStreamEvent[],
    session: session as SessionState,
    title,
  };
}
