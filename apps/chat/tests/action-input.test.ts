import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  InvalidChatActionInputError,
  parseActionInput,
  parseChatId,
  parseChatMessage,
  parseEventIndex,
  parseJsonObject,
  parseJsonObjectList,
} from "../lib/chat/action-input.ts";

const invalid = (message: string) => (error: unknown) =>
  error instanceof InvalidChatActionInputError && error.message === message;

describe("chat server action input", () => {
  it("rejects a session-state save with no session (OTTERCHAT-1W: drizzle 'No values to set')", () => {
    const { session } = parseActionInput({ chatId: "chat-1" });

    assert.throws(() => parseJsonObject(session, "session"), invalid("Invalid session."));
  });

  it("rejects an event append with no event (OTTERCHAT-1G)", () => {
    const { event } = parseActionInput({ chatId: "chat-1", eventIndex: 0 });

    assert.throws(() => parseJsonObject(event, "event"), invalid("Invalid event."));
  });

  it("accepts a well-formed session and event", () => {
    const session = { id: "s1", messages: [] };

    assert.equal(parseJsonObject(session, "session"), session);
    assert.deepEqual(parseJsonObjectList([{ type: "text" }], "events"), [{ type: "text" }]);
  });

  it("rejects null, arrays and primitives where an object is required", () => {
    for (const value of [null, undefined, [], "session", 1, true]) {
      assert.throws(() => parseJsonObject(value, "session"), invalid("Invalid session."));
    }
  });

  it("rejects objects containing NUL characters, which Postgres jsonb cannot store", () => {
    assert.throws(
      () => parseJsonObject({ text: "ab\u0000cd" }, "session"),
      invalid("Invalid session."),
    );
  });

  it("accepts the literal text \\u0000, which is not a NUL character", () => {
    const event = { text: "escape it as \\u0000" };
    assert.equal(parseJsonObject(event, "event"), event);
  });

  it("rejects NUL characters in nested values and keys", () => {
    for (const value of [{ parts: [{ text: "a\u0000" }] }, { ["k\u0000"]: 1 }]) {
      assert.throws(() => parseJsonObject(value, "session"), invalid("Invalid session."));
    }
  });

  it("checks shared references once instead of expanding them", () => {
    let node: Record<string, unknown> = { text: "leaf" };
    for (let depth = 0; depth < 64; depth += 1) {
      node = { left: node, right: node };
    }
    assert.equal(parseJsonObject(node, "session"), node);
  });

  it("rejects BigInts, circular references and binary data", () => {
    const cyclic: Record<string, unknown> = { text: "hi" };
    cyclic.parts = [{ parent: cyclic }];
    for (const value of [{ count: BigInt(1) }, cyclic, { bytes: new Uint8Array(1_000_000) }, { buffer: new ArrayBuffer(8) }]) {
      assert.throws(() => parseJsonObject(value, "session"), invalid("Invalid session."));
    }
  });

  it("checks objects shared between list items once", () => {
    let shared: Record<string, unknown> = { text: "leaf" };
    for (let depth = 0; depth < 64; depth += 1) {
      shared = { left: shared, right: shared };
    }
    const events = Array.from({ length: 10_000 }, () => ({ shared }));
    assert.equal(parseJsonObjectList(events, "events").length, 10_000);
    assert.throws(
      () => parseJsonObjectList([{ shared }, { text: "a\u0000" }], "events"),
      invalid("Invalid events."),
    );
  });

  it("rejects a null or non-object request body", () => {
    for (const value of [null, undefined, "x", 1, []]) {
      assert.throws(() => parseActionInput(value), invalid("Invalid request."));
    }
  });

  it("requires events to be an array of objects", () => {
    assert.throws(() => parseJsonObjectList({ length: 1 }, "events"), invalid("Invalid events."));
    assert.throws(() => parseJsonObjectList(null, "events"), invalid("Invalid events."));
    assert.throws(() => parseJsonObjectList([{}, null], "events"), invalid("Invalid events."));
    assert.deepEqual(parseJsonObjectList([], "events"), []);
  });

  it("requires a non-empty string chat id", () => {
    assert.equal(parseChatId("d2b375a8-8273-485d-a8d4-5e93b3136e35"), "d2b375a8-8273-485d-a8d4-5e93b3136e35");

    for (const value of ["", null, undefined, 42, {}, "a\u0000b"]) {
      assert.throws(() => parseChatId(value), invalid("Invalid chat id."));
    }
  });

  it("requires messages to be strings without NUL characters", () => {
    assert.equal(parseChatMessage("hello"), "hello");

    for (const value of [null, undefined, 42, ["hi"], { text: "hi" }, "ab\u0000cd"]) {
      assert.throws(() => parseChatMessage(value), invalid("Invalid message."));
    }
  });

  it("requires an event index that fits the integer column", () => {
    assert.equal(parseEventIndex(0), 0);
    assert.equal(parseEventIndex(7), 7);
    assert.equal(parseEventIndex(2_147_483_647), 2_147_483_647);

    for (const value of [-1, 2_147_483_648, Number.MAX_SAFE_INTEGER, 1.5, Number.NaN, Number.POSITIVE_INFINITY, "1", null, undefined]) {
      assert.throws(() => parseEventIndex(value), invalid("Invalid event index."));
    }
  });
});
