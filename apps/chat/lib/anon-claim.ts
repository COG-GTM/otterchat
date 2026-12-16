import type { HandleMessageStreamEvent, SessionState } from "eve/client";

export const CLAIM_MAX_EVENTS = 2_000;

export type ClaimAnonChatInput = {
  readonly events: readonly HandleMessageStreamEvent[];
  readonly session: SessionState;
  readonly title: string;
};

// Server actions are public POST endpoints, so the payload is untrusted JSON.
export function parseClaimAnonChatInput(input: unknown): ClaimAnonChatInput {
  if (typeof input !== "object" || input === null) {
    throw new Error("Invalid chat to claim.");
  }

  const { events, session, title } = input as Record<string, unknown>;

  if (
    !Array.isArray(events) ||
    !events.every((event) => typeof event === "object" && event !== null && !Array.isArray(event))
  ) {
    throw new Error("Invalid chat to claim.");
  }

  if (events.length > CLAIM_MAX_EVENTS) {
    throw new Error("Chat is too large to claim.");
  }

  if (
    typeof session !== "object" ||
    session === null ||
    Array.isArray(session) ||
    typeof title !== "string"
  ) {
    throw new Error("Invalid chat to claim.");
  }

  return {
    events: events as HandleMessageStreamEvent[],
    session: session as SessionState,
    title,
  };
}
