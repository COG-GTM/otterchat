import type { HandleMessageStreamEvent, SessionState } from "eve/client";
import { z } from "zod";

export type SkipChatAuthorizationInput = {
  readonly chatId: string;
  readonly events: readonly HandleMessageStreamEvent[];
  readonly session: SessionState;
};

export type SkipChatAuthorizationInputResult =
  | { readonly ok: true; readonly input: SkipChatAuthorizationInput }
  | { readonly ok: false; readonly error: string };

const NO_EVENTS_ERROR = "No authorization events to save.";

const skipChatAuthorizationInputSchema = z.object({
  chatId: z.string().min(1),
  events: z.array(z.looseObject({ type: z.string() })).min(1),
  session: z.looseObject({}),
});

// Server actions are public POST endpoints, so the payload is untrusted even though the UI always sends valid events.
export function parseSkipChatAuthorizationInput(
  input: unknown,
): SkipChatAuthorizationInputResult {
  const result = skipChatAuthorizationInputSchema.safeParse(input);

  if (!result.success) {
    const isEventsIssue = result.error.issues.some((issue) => issue.path[0] === "events");

    return {
      error: isEventsIssue ? NO_EVENTS_ERROR : "Invalid authorization request.",
      ok: false,
    };
  }

  return { input: input as SkipChatAuthorizationInput, ok: true };
}
