import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { getChatMessageInputError, MAX_CHAT_MESSAGE_CHARS } from "../lib/chat/limits.ts";

describe("getChatMessageInputError", () => {
  it("accepts a normal message", () => {
    assert.equal(getChatMessageInputError("Hello otter"), null);
  });

  it("accepts a message at the length limit once trimmed", () => {
    assert.equal(getChatMessageInputError(`  ${"a".repeat(MAX_CHAT_MESSAGE_CHARS)}  `), null);
  });

  it("rejects empty and whitespace-only messages (OTTERCHAT-1V)", () => {
    for (const message of ["", "   ", "\n\t ", "\u00a0\u2003"]) {
      assert.equal(getChatMessageInputError(message), "Message cannot be empty.");
    }
  });

  it("rejects non-string payloads instead of throwing (OTTERCHAT-1T)", () => {
    for (const message of [null, undefined, 42, {}, ["hi"], true]) {
      assert.doesNotThrow(() => getChatMessageInputError(message));
      assert.equal(getChatMessageInputError(message), "Message cannot be empty.");
    }
  });

  it("rejects messages over the length limit", () => {
    assert.equal(
      getChatMessageInputError("a".repeat(MAX_CHAT_MESSAGE_CHARS + 1)),
      `Messages must be ${MAX_CHAT_MESSAGE_CHARS.toLocaleString()} characters or fewer.`,
    );
  });
});
