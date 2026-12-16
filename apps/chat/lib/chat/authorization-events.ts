import type { HandleMessageStreamEvent } from "eve/client";

export const NO_AUTHORIZATION_EVENTS_ERROR = "No authorization events to save.";

export type SkipAuthorizationEventsValidation =
  | { readonly ok: true; readonly events: readonly HandleMessageStreamEvent[] }
  | { readonly ok: false; readonly error: string };

export function validateSkipAuthorizationEvents(
  events: unknown,
): SkipAuthorizationEventsValidation {
  if (!Array.isArray(events) || events.length === 0) {
    return { ok: false, error: NO_AUTHORIZATION_EVENTS_ERROR };
  }

  return { ok: true, events };
}
