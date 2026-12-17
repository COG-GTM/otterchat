import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { HandleMessageStreamEvent } from "eve/client";

import { stripInlineAttachmentData } from "../lib/chat/events.ts";

const SERVER_ACTION_BODY_LIMIT_BYTES = 1024 * 1024;

function messageReceived(parts: unknown): HandleMessageStreamEvent {
  return {
    data: { message: "what is in this image?", parts, sequence: 3, turnId: "s1:t1" },
    type: "message.received",
  } as HandleMessageStreamEvent;
}

describe("stripInlineAttachmentData", () => {
  it("keeps a chat event with a 2 MB attachment under the 1 MB Server Action body limit", () => {
    const dataUrl = `data:image/png;base64,${Buffer.alloc(2 * 1024 * 1024).toString("base64")}`;
    const event = messageReceived([
      { text: "what is in this image?", type: "text" },
      { filename: "photo.png", mediaType: "image/png", size: 2 * 1024 * 1024, type: "file", url: dataUrl },
    ]);

    assert.ok(JSON.stringify({ event }).length > SERVER_ACTION_BODY_LIMIT_BYTES);

    const stripped = stripInlineAttachmentData(event);

    assert.ok(JSON.stringify({ event: stripped }).length < SERVER_ACTION_BODY_LIMIT_BYTES);
    assert.deepEqual(stripped, messageReceived([
      { text: "what is in this image?", type: "text" },
      { filename: "photo.png", mediaType: "image/png", size: 2 * 1024 * 1024, type: "file" },
    ]));
  });

  it("does not mutate the original event", () => {
    const event = messageReceived([
      { filename: "a.pdf", mediaType: "application/pdf", type: "file", url: "data:application/pdf;base64,AAAA" },
    ]);
    const before = structuredClone(event);

    stripInlineAttachmentData(event);

    assert.deepEqual(event, before);
  });

  it("keeps http(s) attachment URLs", () => {
    const event = messageReceived([
      { filename: "a.png", mediaType: "image/png", type: "file", url: "https://blob.example/a.png" },
    ]);

    assert.equal(stripInlineAttachmentData(event), event);
  });

  it("returns message.received events without parts unchanged", () => {
    const event = messageReceived(undefined);

    assert.equal(stripInlineAttachmentData(event), event);
  });

  it("returns other event types unchanged", () => {
    const event = {
      data: { sequence: 1, turnId: "s1:t1" },
      type: "turn.started",
    } as HandleMessageStreamEvent;

    assert.equal(stripInlineAttachmentData(event), event);
  });
});
