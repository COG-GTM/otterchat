import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { assertChatMessageLength, MAX_CHAT_MESSAGE_CHARS } from "../lib/chat/limits.ts";

describe("assertChatMessageLength", () => {
  it("accepts a normal chat message", () => {
    assert.doesNotThrow(() => assertChatMessageLength("Hello otter"));
  });

  it("accepts an empty string and a message at the limit", () => {
    assert.doesNotThrow(() => assertChatMessageLength(""));
    assert.doesNotThrow(() => assertChatMessageLength("a".repeat(MAX_CHAT_MESSAGE_CHARS)));
  });

  it("rejects messages over the limit", () => {
    assert.throws(
      () => assertChatMessageLength("a".repeat(MAX_CHAT_MESSAGE_CHARS + 1)),
      /characters or fewer/,
    );
  });

  // OTTERCHAT-1D: a server action payload with a falsy non-string pendingUserMessage
  // reached `pendingUserMessage?.trim()` and threw "b?.trim is not a function".
  for (const [label, value] of [
    ["false", false],
    ["0", 0],
    ["null", null],
    ["a number", 42],
    ["an object", { text: "hi" }],
    ["an array", ["hi"]],
  ] as const) {
    it(`rejects ${label} with a clear error instead of a TypeError`, () => {
      assert.throws(() => assertChatMessageLength(value), {
        name: "Error",
        message: "Message must be a string.",
      });
    });
  }
});
