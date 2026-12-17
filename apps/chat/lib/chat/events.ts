import type { HandleMessageStreamEvent } from "eve/client";

export function isChatTurnSettledEvent(event: HandleMessageStreamEvent) {
  return (
    event.type === "authorization.required" ||
    event.type === "session.completed" ||
    event.type === "session.failed" ||
    event.type === "session.waiting"
  );
}

/**
 * Attachments reach eve as base64 `data:` URLs, which eve echoes into
 * `message.received` parts. Persisting them blows past the 1 MB Server Action
 * body limit, so keep only the renderable metadata.
 */
export function stripInlineAttachmentData(
  event: HandleMessageStreamEvent,
): HandleMessageStreamEvent {
  if (
    event.type !== "message.received" ||
    !event.data.parts?.some((part) => part.type === "file" && part.url?.startsWith("data:"))
  ) {
    return event;
  }

  return {
    ...event,
    data: {
      ...event.data,
      parts: event.data.parts.map((part) => {
        if (part.type !== "file" || !part.url?.startsWith("data:")) {
          return part;
        }

        const { url: _url, ...metadata } = part;
        return metadata;
      }),
    },
  };
}
