import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { HandleMessageStreamEvent } from "eve/client";

import {
  collectInlineAttachments,
  toPersistableChatEvent,
  toPersistableChatEvents,
} from "../lib/chat/attachment-persistence.ts";

// Next.js Server Actions reject request bodies over `serverActions.bodySizeLimit` (default 1 MB) with a 413.
const SERVER_ACTION_BODY_LIMIT_BYTES = 1024 * 1024;

function dataUrl(mediaType: string, bytes: number) {
  return `data:${mediaType};base64,${Buffer.alloc(bytes, 7).toString("base64")}`;
}

function messageReceived(
  parts: NonNullable<
    Extract<HandleMessageStreamEvent, { type: "message.received" }>["data"]["parts"]
  >,
): HandleMessageStreamEvent {
  return {
    data: { message: "look at this", parts, sequence: 0, turnId: "turn-1" },
    type: "message.received",
  };
}

function serverActionBodyBytes(input: unknown) {
  return Buffer.byteLength(JSON.stringify([input]), "utf8");
}

function persistedFileParts(event: HandleMessageStreamEvent) {
  assert.equal(event.type, "message.received");
  return event.type === "message.received"
    ? (event.data.parts ?? []).filter((part) => part.type === "file")
    : [];
}

const largeImage = dataUrl("image/png", 1.5 * 1024 * 1024);
const session = { sessionId: "session-1", streamIndex: 3 };

describe("persisted chat events stay under the 1 MB Server Action body limit (OTTERCHAT-2B)", () => {
  it("appendChatEventAction payload for a message with a >1 MB image data URL fits under 1 MB", () => {
    const event = messageReceived([
      { text: "look at this", type: "text" },
      { filename: "photo.png", mediaType: "image/png", type: "file", url: largeImage },
    ]);

    assert.ok(serverActionBodyBytes({ chatId: "c", event, eventIndex: 1 }) > SERVER_ACTION_BODY_LIMIT_BYTES);

    const persisted = toPersistableChatEvent(event);

    assert.ok(
      serverActionBodyBytes({ chatId: "c", event: persisted, eventIndex: 1 }) <
        SERVER_ACTION_BODY_LIMIT_BYTES,
    );
    assert.deepEqual(persistedFileParts(persisted), [
      { filename: "photo.png", mediaType: "image/png", type: "file" },
    ]);
  });

  it("swaps the data URL for its hosted Blob URL so the image still renders from history", () => {
    const hostedUrl = "https://store.public.blob.vercel-storage.com/chat-attachments/photo-abc.png";
    const event = messageReceived([
      { filename: "photo.png", mediaType: "image/png", type: "file", url: largeImage },
    ]);

    const persisted = toPersistableChatEvent(event, new Map([[largeImage, hostedUrl]]));

    assert.deepEqual(persistedFileParts(persisted), [
      { filename: "photo.png", mediaType: "image/png", type: "file", url: hostedUrl },
    ]);
  });

  it("saveChatSnapshotAction payload with multiple large attachments (images + PDF) fits under 1 MB", () => {
    const images = [1, 2, 3].map((n) => dataUrl("image/jpeg", n * 1024 * 1024));
    const pdf = dataUrl("application/pdf", 2 * 1024 * 1024);
    const events: HandleMessageStreamEvent[] = [
      { data: {}, type: "session.started" },
      messageReceived([
        { text: "compare these", type: "text" },
        ...images.map((url, index) => ({
          filename: `img-${index}.jpg`,
          mediaType: "image/jpeg",
          type: "file" as const,
          url,
        })),
        { filename: "spec.pdf", mediaType: "application/pdf", type: "file", url: pdf },
      ]),
      { type: "session.completed" },
    ];
    const hostedUrls = new Map(
      images.map((url, index) => [url, `https://blob.example/img-${index}.jpg`]),
    );

    assert.equal(collectInlineAttachments(events).length, 4);
    assert.ok(serverActionBodyBytes({ chatId: "c", events, session }) > SERVER_ACTION_BODY_LIMIT_BYTES);

    const persisted = toPersistableChatEvents(events, hostedUrls);

    assert.ok(
      serverActionBodyBytes({ chatId: "c", events: persisted, session }) <
        SERVER_ACTION_BODY_LIMIT_BYTES,
    );
    assert.deepEqual(
      persistedFileParts(persisted[1]!).map((part) => part.url),
      [...images.map((_, index) => `https://blob.example/img-${index}.jpg`), undefined],
    );
  });

  it("also replaces a small (<1 MB) attachment data URL, keeping its filename and media type", () => {
    const smallImage = dataUrl("image/gif", 10 * 1024);
    const event = messageReceived([
      { filename: "tiny.gif", mediaType: "image/gif", type: "file", url: smallImage },
    ]);

    const persisted = toPersistableChatEvent(event);

    assert.ok(!JSON.stringify(persisted).includes("data:"));
    assert.deepEqual(persistedFileParts(persisted), [
      { filename: "tiny.gif", mediaType: "image/gif", type: "file" },
    ]);
  });

  it("leaves text-only messages, already-hosted attachments and other events unchanged", () => {
    const textOnly = messageReceived([{ text: "hello", type: "text" }]);
    const hosted = messageReceived([
      { filename: "a.png", mediaType: "image/png", type: "file", url: "https://blob.example/a.png" },
    ]);
    const completed: HandleMessageStreamEvent = { type: "session.completed" };

    assert.equal(toPersistableChatEvent(textOnly), textOnly);
    assert.equal(toPersistableChatEvent(hosted), hosted);
    assert.equal(toPersistableChatEvent(completed), completed);
    assert.deepEqual(collectInlineAttachments([textOnly, hosted, completed]), []);
  });
});
