import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  assertChatMessageLength,
  assertOptionalChatMessage,
  MAX_CHAT_MESSAGE_CHARS,
} from "../lib/chat/limits.ts";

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

// createChatAction validates its optional pendingUserMessage with this guard, so falsy
// non-strings must not be skipped the way the old `if (input?.pendingUserMessage)` check did.
describe("assertOptionalChatMessage", () => {
  it("allows an omitted message", () => {
    assert.doesNotThrow(() => assertOptionalChatMessage(undefined));
  });

  it("allows a string message", () => {
    assert.doesNotThrow(() => assertOptionalChatMessage("Hello otter"));
    assert.doesNotThrow(() => assertOptionalChatMessage(""));
  });

  for (const [label, value] of [
    ["false", false],
    ["0", 0],
    ["null", null],
    ["NaN", Number.NaN],
  ] as const) {
    it(`rejects falsy non-string ${label}`, () => {
      assert.throws(() => assertOptionalChatMessage(value), {
        name: "Error",
        message: "Message must be a string.",
      });
    });
  }

  it("still enforces the length limit", () => {
    assert.throws(
      () => assertOptionalChatMessage("a".repeat(MAX_CHAT_MESSAGE_CHARS + 1)),
      /characters or fewer/,
    );
  });
});
