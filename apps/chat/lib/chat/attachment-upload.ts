"use client";

import { upload } from "@vercel/blob/client";
import type { HandleMessageStreamEvent } from "eve/client";
import {
  collectInlineAttachments,
  type HostedAttachmentUrls,
  type InlineAttachment,
} from "@/lib/chat/attachment-persistence";

const hostedUrlsByDataUrl = new Map<string, Promise<string | null>>();

async function hostAttachment(attachment: InlineAttachment) {
  try {
    const base64 = attachment.dataUrl.slice(attachment.dataUrl.indexOf(",") + 1);
    const body = new Blob([Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))], {
      type: attachment.mediaType,
    });
    const blob = await upload(
      `chat-attachments/${attachment.filename ?? "attachment"}`,
      body,
      {
        access: "public",
        contentType: attachment.mediaType,
        handleUploadUrl: "/api/attachments",
      },
    );

    return blob.url;
  } catch {
    return null;
  }
}

/** Uploads image attachments (the only ones history renders) to Vercel Blob, once per data URL. */
export async function hostInlineAttachments(
  events: readonly HandleMessageStreamEvent[],
): Promise<HostedAttachmentUrls> {
  const images = collectInlineAttachments(events).filter((attachment) =>
    attachment.mediaType.startsWith("image/"),
  );
  const hosted = await Promise.all(
    images.map(async (attachment) => {
      let pending = hostedUrlsByDataUrl.get(attachment.dataUrl);

      if (!pending) {
        pending = hostAttachment(attachment).then((url) => {
          if (!url) {
            hostedUrlsByDataUrl.delete(attachment.dataUrl);
          }

          return url;
        });
        hostedUrlsByDataUrl.set(attachment.dataUrl, pending);
      }

      return [attachment.dataUrl, await pending] as const;
    }),
  );

  return new Map(
    hosted.filter((entry): entry is readonly [string, string] => entry[1] !== null),
  );
}

export async function settledHostedAttachmentUrls(
  events: readonly HandleMessageStreamEvent[],
): Promise<HostedAttachmentUrls> {
  const settled = await Promise.all(
    collectInlineAttachments(events).map(async ({ dataUrl }) => {
      const pending = hostedUrlsByDataUrl.get(dataUrl);

      // An upload that already finished wins the race against the immediate null.
      return [dataUrl, pending ? await Promise.race([pending, null]) : null] as const;
    }),
  );

  return new Map(
    settled.filter((entry): entry is readonly [string, string] => entry[1] !== null),
  );
}
