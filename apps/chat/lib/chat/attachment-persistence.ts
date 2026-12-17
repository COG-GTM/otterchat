import type { HandleMessageStreamEvent, MessageReceivedPart } from "eve/client";

type FilePart = Extract<MessageReceivedPart, { readonly type: "file" }>;

export type InlineAttachment = {
  readonly dataUrl: string;
  readonly filename: string | undefined;
  readonly mediaType: string;
};

/** Maps an attachment's inline `data:` URL to its hosted (Vercel Blob) URL. */
export type HostedAttachmentUrls = ReadonlyMap<string, string>;

const NO_HOSTED_URLS: HostedAttachmentUrls = new Map();

function isInlineDataUrl(url: string | undefined): url is string {
  return url?.startsWith("data:") ?? false;
}

function inlineFileParts(event: HandleMessageStreamEvent) {
  if (event.type !== "message.received") {
    return [];
  }

  return (event.data.parts ?? []).filter(
    (part): part is FilePart & { readonly url: string } =>
      part.type === "file" && isInlineDataUrl(part.url),
  );
}

export function collectInlineAttachments(
  events: readonly HandleMessageStreamEvent[],
): InlineAttachment[] {
  const attachments = new Map<string, InlineAttachment>();

  for (const part of events.flatMap(inlineFileParts)) {
    attachments.set(part.url, {
      dataUrl: part.url,
      filename: part.filename,
      mediaType: part.mediaType,
    });
  }

  return [...attachments.values()];
}

/**
 * eve echoes composer attachments back as base64 `data:` URLs in `message.received`.
 * Server Action bodies are capped at 1 MB (and Vercel requests at 4.5 MB), so
 * persisted events swap them for hosted URLs, or drop the URL (the attachment
 * then renders as a filename chip) when it could not be hosted.
 */
export function toPersistableChatEvent(
  event: HandleMessageStreamEvent,
  hostedUrls: HostedAttachmentUrls = NO_HOSTED_URLS,
): HandleMessageStreamEvent {
  if (event.type !== "message.received" || inlineFileParts(event).length === 0) {
    return event;
  }

  return {
    ...event,
    data: {
      ...event.data,
      parts: event.data.parts?.map((part) => {
        if (part.type !== "file" || !isInlineDataUrl(part.url)) {
          return part;
        }

        const { url, ...rest } = part;
        const hostedUrl = hostedUrls.get(url);

        return hostedUrl ? { ...rest, url: hostedUrl } : rest;
      }),
    },
  };
}

export function toPersistableChatEvents(
  events: readonly HandleMessageStreamEvent[],
  hostedUrls: HostedAttachmentUrls = NO_HOSTED_URLS,
) {
  return events.map((event) => toPersistableChatEvent(event, hostedUrls));
}
