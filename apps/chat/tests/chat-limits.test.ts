import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  assertChatMessageLength,
  assertOptionalChatMessage,
  getChatMessageLengthError,
  INVALID_CHAT_MESSAGE_ERROR,
  MAX_CHAT_MESSAGE_CHARS,
} from "../lib/chat/limits.ts";

describe("assertChatMessageLength", () => {
  it("accepts normal string messages", () => {
    assert.doesNotThrow(() => assertChatMessageLength("hello otter"));
    assert.doesNotThrow(() => assertChatMessageLength(""));
    assert.doesNotThrow(() => assertChatMessageLength("x".repeat(MAX_CHAT_MESSAGE_CHARS)));
  });

  it("rejects over-length strings with the length error", () => {
    assert.throws(
      () => assertChatMessageLength("x".repeat(MAX_CHAT_MESSAGE_CHARS + 1)),
      { message: getChatMessageLengthError("x".repeat(MAX_CHAT_MESSAGE_CHARS + 1)) ?? "" },
    );
  });

  // OTTERCHAT-1B: server actions received non-string payloads and threw `a.trim is not a function`.
  for (const value of [42, ["hi"], { text: "hi" }, true]) {
    it(`rejects truthy non-string ${JSON.stringify(value)} with a clear error, not a TypeError`, () => {
      assert.throws(() => assertChatMessageLength(value), {
        name: "Error",
        message: INVALID_CHAT_MESSAGE_ERROR,
      });
    });
  }

  // OTTERCHAT-1D: falsy non-strings skipped the length check and threw `b?.trim is not a function` later.
  for (const value of [0, false, null, undefined, Number.NaN]) {
    it(`rejects falsy non-string ${String(value)} with a clear error, not a TypeError`, () => {
      assert.throws(() => assertChatMessageLength(value), {
        name: "Error",
        message: INVALID_CHAT_MESSAGE_ERROR,
      });
    });
  }
});

// createChatAction validates pendingUserMessage through assertOptionalChatMessage.
describe("assertOptionalChatMessage", () => {
  it("treats a missing message as no pending message", () => {
    assert.equal(assertOptionalChatMessage(undefined), undefined);
    assert.equal(assertOptionalChatMessage(null), undefined);
  });

  it("returns string messages, including empty ones", () => {
    assert.equal(assertOptionalChatMessage("hello otter"), "hello otter");
    assert.equal(assertOptionalChatMessage(""), "");
  });

  // OTTERCHAT-1D: falsy non-strings used to skip validation and throw `b?.trim is not a function` in createChat.
  for (const value of [0, false, Number.NaN, 42, ["hi"], { text: "hi" }]) {
    it(`rejects non-string ${JSON.stringify(value)} instead of passing it to createChat`, () => {
      assert.throws(() => assertOptionalChatMessage(value), {
        name: "Error",
        message: INVALID_CHAT_MESSAGE_ERROR,
      });
    });
  }
});
