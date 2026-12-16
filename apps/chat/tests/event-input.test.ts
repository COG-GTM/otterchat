import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { parseAppendChatEventInput } from "../lib/chat/event-input.ts";

const validEvent = {
  data: { wait: "next-user-message" },
  meta: { at: "2026-12-16T20:25:00.000Z" },
  type: "session.waiting",
};

describe("parseAppendChatEventInput", () => {
  it("accepts the payload the chat client sends", () => {
    const input = { chatId: "chat-1", event: validEvent, eventIndex: 3 };

    assert.deepEqual(parseAppendChatEventInput(input), input);
  });

  it("accepts the first event index", () => {
    assert.equal(
      parseAppendChatEventInput({ chatId: "chat-1", event: validEvent, eventIndex: 0 }).eventIndex,
      0,
    );
  });

  it("accepts the largest index the int4 column can store", () => {
    assert.equal(
      parseAppendChatEventInput({ chatId: "chat-1", event: validEvent, eventIndex: 2_147_483_647 })
        .eventIndex,
      2_147_483_647,
    );
  });

  it("rejects a missing event instead of building an empty upsert SET (OTTERCHAT-1G)", () => {
    assert.throws(
      () => parseAppendChatEventInput({ chatId: "chat-1", eventIndex: 0 }),
      /Invalid chat event\./,
    );
  });

  it("rejects a null payload (OTTERCHAT-1F)", () => {
    assert.throws(() => parseAppendChatEventInput(null), /Invalid chat event\./);
    assert.throws(() => parseAppendChatEventInput(undefined), /Invalid chat event\./);
  });

  it("rejects a NaN event index (OTTERCHAT-1H)", () => {
    assert.throws(
      () => parseAppendChatEventInput({ chatId: "chat-1", event: validEvent, eventIndex: Number.NaN }),
      /Invalid chat event\./,
    );
  });

  it("rejects negative, fractional, non-numeric and out-of-range event indexes", () => {
    for (const eventIndex of [-1, 1.5, "2", Number.POSITIVE_INFINITY, 2_147_483_648]) {
      assert.throws(
        () => parseAppendChatEventInput({ chatId: "chat-1", event: validEvent, eventIndex }),
        /Invalid chat event\./,
      );
    }
  });

  it("rejects events that are null, arrays or missing a type", () => {
    for (const event of [null, [], {}, { type: "" }, { type: 1 }, "session.waiting"]) {
      assert.throws(
        () => parseAppendChatEventInput({ chatId: "chat-1", event, eventIndex: 0 }),
        /Invalid chat event\./,
      );
    }
  });

  it("rejects an empty or non-string chat id", () => {
    for (const chatId of ["", null, 42]) {
      assert.throws(
        () => parseAppendChatEventInput({ chatId, event: validEvent, eventIndex: 0 }),
        /Invalid chat event\./,
      );
    }
  });
});
