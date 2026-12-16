import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  assertChatMessageLength,
  getChatMessageLengthError,
  MAX_CHAT_MESSAGE_CHARS,
} from "../lib/chat/limits.ts";

describe("assertChatMessageLength", () => {
  it("accepts a normal message", () => {
    assert.doesNotThrow(() => assertChatMessageLength("hello"));
  });

  it("rejects a missing message with a validation error instead of a TypeError (OTTERCHAT-1T)", () => {
    assert.throws(
      () => assertChatMessageLength(undefined),
      (error: unknown) =>
        error instanceof Error &&
        !(error instanceof TypeError) &&
        error.message === "Message must be text.",
    );
  });

  it("rejects non-string payloads sent straight to the server action (OTTERCHAT-1B)", () => {
    for (const payload of [null, 42, {}, ["hi"], true]) {
      assert.throws(() => assertChatMessageLength(payload), {
        message: "Message must be text.",
      });
    }
  });

  it("still rejects messages over the length limit", () => {
    assert.throws(() => assertChatMessageLength("a".repeat(MAX_CHAT_MESSAGE_CHARS + 1)), {
      message: `Messages must be ${MAX_CHAT_MESSAGE_CHARS.toLocaleString()} characters or fewer.`,
    });
  });
});

describe("getChatMessageLengthError", () => {
  it("allows a message exactly at the limit after trimming", () => {
    assert.equal(getChatMessageLengthError(` ${"a".repeat(MAX_CHAT_MESSAGE_CHARS)} `), null);
  });
});
