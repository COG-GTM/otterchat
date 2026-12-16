import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  assertChatMessageLength,
  assertOptionalChatMessageLength,
  getChatMessageLengthError,
  MAX_CHAT_MESSAGE_CHARS,
} from "../lib/chat/limits.ts";

const nonStringMessages: ReadonlyArray<readonly [string, unknown]> = [
  ["a number", 42],
  ["an object", { text: "hello" }],
  ["an array", ["hello"]],
  ["null", null],
];

const CHAT_MESSAGE_TYPE_ERROR = "Message must be a string.";
const tooLongError = `Messages must be ${MAX_CHAT_MESSAGE_CHARS.toLocaleString()} characters or fewer.`;

describe("chat message input validation (OTTERCHAT-1B)", () => {
  for (const [label, value] of nonStringMessages) {
    it(`rejects ${label} pendingUserMessage/message with a validation Error instead of a TypeError`, () => {
      assert.throws(
        () => assertChatMessageLength(value),
        (error: unknown) =>
          error instanceof Error &&
          !(error instanceof TypeError) &&
          error.message === CHAT_MESSAGE_TYPE_ERROR,
      );
    });

    it(`reports a type error for ${label} without calling .trim()`, () => {
      assert.equal(getChatMessageLengthError(value), CHAT_MESSAGE_TYPE_ERROR);
    });
  }

  it("accepts an empty string (emptiness is enforced separately)", () => {
    assert.equal(getChatMessageLengthError(""), null);
    assert.doesNotThrow(() => assertChatMessageLength(""));
  });

  it("accepts a whitespace-only string", () => {
    assert.equal(getChatMessageLengthError("   \n\t  "), null);
    assert.doesNotThrow(() => assertChatMessageLength("   \n\t  "));
  });

  it(`accepts a message of exactly ${MAX_CHAT_MESSAGE_CHARS} characters`, () => {
    const message = "a".repeat(MAX_CHAT_MESSAGE_CHARS);
    assert.equal(getChatMessageLengthError(message), null);
    assert.doesNotThrow(() => assertChatMessageLength(message));
  });

  it(`rejects a message of ${MAX_CHAT_MESSAGE_CHARS + 1} characters with the length error`, () => {
    const message = "a".repeat(MAX_CHAT_MESSAGE_CHARS + 1);
    assert.equal(getChatMessageLengthError(message), tooLongError);
    assert.throws(() => assertChatMessageLength(message), { message: tooLongError });
  });

  describe("optional pendingUserMessage (createChatAction)", () => {
    it("allows an omitted pendingUserMessage (undefined)", () => {
      assert.doesNotThrow(() => assertOptionalChatMessageLength(undefined));
    });

    for (const [label, value] of nonStringMessages) {
      it(`rejects ${label} instead of treating it as omitted`, () => {
        assert.throws(() => assertOptionalChatMessageLength(value), {
          message: CHAT_MESSAGE_TYPE_ERROR,
        });
      });
    }

    it("still enforces the length limit on a provided pendingUserMessage", () => {
      assert.throws(() => assertOptionalChatMessageLength("a".repeat(MAX_CHAT_MESSAGE_CHARS + 1)), {
        message: tooLongError,
      });
    });
  });
});
