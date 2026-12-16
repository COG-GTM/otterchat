import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { parseChatSnapshotInput } from "../lib/chat/snapshot-input.ts";

const validInput = {
  chatId: "d92ba275-6aba-44f0-bd3c-2351c653b67f",
  events: [{ data: { wait: "next-user-message" }, type: "session.waiting" }],
  session: { sessionId: "session-1", streamIndex: 1 },
};

describe("parseChatSnapshotInput", () => {
  it("accepts a well-formed snapshot and keeps every event field", () => {
    assert.deepEqual(parseChatSnapshotInput(validInput), validInput);
  });

  it("accepts an empty events array", () => {
    assert.deepEqual(parseChatSnapshotInput({ ...validInput, events: [] }).events, []);
  });

  it("rejects null events (OTTERCHAT-1Y) with a clear error instead of a TypeError", () => {
    assert.throws(() => parseChatSnapshotInput({ ...validInput, events: null }), {
      message: "Invalid chat snapshot.",
      name: "Error",
    });
  });

  it("rejects missing or non-array events", () => {
    for (const events of [undefined, "events", 1, { length: 1 }]) {
      assert.throws(() => parseChatSnapshotInput({ ...validInput, events }), /Invalid chat snapshot/);
    }
  });

  it("rejects events that are not stream event objects", () => {
    for (const events of [[null], ["event"], [{}]]) {
      assert.throws(() => parseChatSnapshotInput({ ...validInput, events }), /Invalid chat snapshot/);
    }
  });

  it("rejects a null input, a missing chatId or a missing session", () => {
    const { chatId: _chatId, ...withoutChatId } = validInput;
    for (const input of [null, undefined, withoutChatId, { ...validInput, chatId: "" }, { ...validInput, session: null }]) {
      assert.throws(() => parseChatSnapshotInput(input), /Invalid chat snapshot/);
    }
  });
});

describe("parseChatSnapshotInput with large malformed payloads", () => {
  it("rejects a large array of invalid events", () => {
    const events = Array.from({ length: 100_000 }, () => null);
    assert.throws(() => parseChatSnapshotInput({ ...validInput, events }), /Invalid chat snapshot/);
  });

  it("stops validating events at the first invalid one", () => {
    let laterEventReads = 0;
    const laterEvent = {
      get type() {
        laterEventReads += 1;
        return "session.waiting";
      },
    };
    assert.throws(
      () => parseChatSnapshotInput({ ...validInput, events: [null, laterEvent] }),
      /Invalid chat snapshot/,
    );
    assert.equal(laterEventReads, 0);
  });
});
