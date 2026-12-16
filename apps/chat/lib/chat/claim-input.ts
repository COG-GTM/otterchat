import type { HandleMessageStreamEvent, SessionState } from "eve/client";

export type ClaimAnonChatInput = {
  readonly events: readonly HandleMessageStreamEvent[];
  readonly session: SessionState;
  readonly title: string;
};

export function parseClaimAnonChatInput(input: unknown): ClaimAnonChatInput {
  if (typeof input !== "object" || input === null) {
    throw new Error("Invalid chat payload.");
  }

  const { events, session, title } = input as Record<string, unknown>;

  if (
    typeof title !== "string" ||
    !Array.isArray(events) ||
    typeof session !== "object" ||
    session === null
  ) {
    throw new Error("Invalid chat payload.");
  }

  return {
    events: events as HandleMessageStreamEvent[],
    session: session as SessionState,
    title,
  };
}
