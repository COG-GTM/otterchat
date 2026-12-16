import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  INVALID_CHAT_PAYLOAD,
  parseAppendChatEventInput,
  parseChatId,
  parseChatSessionInput,
  parseChatSnapshotInput,
  parseCreateChatInput,
  parsePendingMessageInput,
} from "../lib/chat/action-input.ts";

const invalid = { message: INVALID_CHAT_PAYLOAD };
const chatId = "16a30ce2-3975-426f-b0c7-f57b9956d8c8";
const event = { type: "text-delta", delta: "hi", nested: { parts: [{ text: "a" }] } };
const session = { messages: [{ role: "user", content: "hi" }], cursor: 3 };

function circularObject() {
  const value: Record<string, unknown> = { type: "text-delta" };
  value.self = [value];
  return value;
}

function circularArray() {
  const value: unknown[] = [];
  value.push(value);
  return value;
}

describe("chat server action input validation", () => {
  it("rejects the OTTERCHAT-27 payload (obj.self = [obj]) before it reaches a jsonb column", () => {
    assert.throws(
      () => parseAppendChatEventInput({ chatId, event: circularObject(), eventIndex: 0 }),
      invalid,
    );
    assert.throws(() => parseChatSessionInput({ chatId, session: circularObject() }), invalid);
    assert.throws(
      () => parseChatSnapshotInput({ chatId, events: [event], session: circularObject() }),
      invalid,
    );
  });

  it("rejects the OTTERCHAT-26 payload (arr[0] = arr) nested in events", () => {
    assert.throws(
      () => parseChatSnapshotInput({ chatId, events: [{ parts: circularArray() }], session }),
      invalid,
    );
    assert.throws(() => parseChatSnapshotInput({ chatId, events: circularArray(), session }), invalid);
  });

  it("rejects values JSON.stringify cannot encode", () => {
    assert.throws(
      () => parseAppendChatEventInput({ chatId, event: { big: BigInt(1) }, eventIndex: 0 }),
      invalid,
    );
  });

  it("rejects shared-reference payloads that expand exponentially, without stalling", () => {
    let node: unknown = { leaf: true };
    for (let depth = 0; depth < 64; depth += 1) {
      node = [node, node];
    }

    const startedAt = performance.now();
    assert.throws(
      () => parseAppendChatEventInput({ chatId, event: { node }, eventIndex: 0 }),
      invalid,
    );
    assert.ok(performance.now() - startedAt < 2000);
  });

  it("shares the size budget across every event in a snapshot", () => {
    let node: unknown = { leaf: true };
    for (let depth = 0; depth < 16; depth += 1) {
      node = [node, node];
    }

    const events = Array.from({ length: 12 }, () => ({ node }));
    assert.throws(() => parseChatSnapshotInput({ chatId, events, session }), invalid);
    assert.doesNotThrow(() => parseChatSnapshotInput({ chatId, events: events.slice(0, 1), session }));
  });

  it("rejects a shared long string that expands past the size budget", () => {
    const chunk = { text: "x".repeat(100_000) };
    const event = { items: Array.from({ length: 100 }, () => chunk) };

    assert.throws(() => parseAppendChatEventInput({ chatId, event, eventIndex: 0 }), invalid);
  });

  it("accepts long acyclic histories with many small events", () => {
    const events = Array.from({ length: 150_000 }, (_, index) => ({
      type: "text-delta",
      part: { index },
    }));

    assert.doesNotThrow(() => parseChatSnapshotInput({ chatId, events, session }));
  });

  it("accepts well-formed payloads, including shared (non-circular) references", () => {
    const shared = { text: "same" };
    const sharedEvent = { a: shared, b: [shared], optional: undefined };

    assert.deepEqual(parseAppendChatEventInput({ chatId, event, eventIndex: 2 }), {
      chatId,
      event,
      eventIndex: 2,
    });
    assert.deepEqual(parseChatSnapshotInput({ chatId, events: [event, sharedEvent], session }), {
      chatId,
      events: [event, sharedEvent],
      session,
    });
    assert.deepEqual(parseChatSessionInput({ chatId, session }), { chatId, session });
    assert.doesNotThrow(() => JSON.stringify(sharedEvent));
  });

  it("rejects null, missing or wrongly-typed fields seen in the same probing burst", () => {
    assert.throws(() => parseAppendChatEventInput(null), invalid);
    assert.throws(() => parseChatSessionInput({ chatId, session: null }), invalid);
    assert.throws(() => parseChatSessionInput({ chatId, session: [session] }), invalid);
    assert.throws(() => parseChatSnapshotInput({ chatId, events: "nope", session }), invalid);
    assert.throws(() => parseChatSnapshotInput({ chatId, events: [null], session }), invalid);
    assert.throws(() => parsePendingMessageInput({ chatId, message: 42 }), invalid);
    assert.throws(() => parsePendingMessageInput({ chatId: null, message: "hi" }), invalid);
    assert.throws(() => parseChatId({}), invalid);
    assert.throws(() => parseChatId(""), invalid);
    assert.throws(() => parseCreateChatInput({ pendingUserMessage: ["hi"] }), invalid);
  });

  it("rejects event indexes that are not non-negative integers", () => {
    for (const eventIndex of [-1, 1.5, Number.NaN, "0", null]) {
      assert.throws(() => parseAppendChatEventInput({ chatId, event, eventIndex }), invalid);
    }
  });

  it("keeps createChat's optional input optional", () => {
    assert.deepEqual(parseCreateChatInput(undefined), {});
    assert.deepEqual(parseCreateChatInput({}), { pendingUserMessage: undefined });
    assert.deepEqual(parseCreateChatInput({ pendingUserMessage: "hello" }), {
      pendingUserMessage: "hello",
    });
    assert.deepEqual(parsePendingMessageInput({ chatId, message: "hi" }), { chatId, message: "hi" });
  });
});
