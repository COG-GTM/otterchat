import type { HandleMessageStreamEvent, SessionState } from "eve/client";

export type ClaimAnonChatInput = {
  readonly events: readonly HandleMessageStreamEvent[];
  readonly session: SessionState;
  readonly title: string;
};

// Server action arguments come from the client unvalidated; reject malformed
// payloads before they reach the database layer.
export function parseClaimAnonChatInput(input: unknown): ClaimAnonChatInput {
  if (!isPlainObject(input)) {
    throw new Error("Invalid chat to claim.");
  }

  const { events, session, title } = input;

  if (!Array.isArray(events)) {
    throw new Error("Invalid chat to claim: events must be an array.");
  }

  if (typeof title !== "string") {
    throw new Error("Invalid chat to claim: title must be a string.");
  }

  if (!isPlainObject(session)) {
    throw new Error("Invalid chat to claim: session must be an object.");
  }

  return {
    events: events as HandleMessageStreamEvent[],
    session: session as unknown as SessionState,
    title,
  };
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
