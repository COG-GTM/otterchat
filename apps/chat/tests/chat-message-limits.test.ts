import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import * as limits from "../lib/chat/limits.ts";

const TYPE_ERROR = "Messages must be text.";
const TOO_LONG_ERROR = `Messages must be ${limits.MAX_CHAT_MESSAGE_CHARS.toLocaleString()} characters or fewer.`;

// Mirrors React's createTemporaryReference (react-server-dom-*/server): a Proxy
// around a function whose `get` trap throws on any property access, e.g. `.trim`.
function createTemporaryClientReferenceLike() {
  return new Proxy(function () {}, {
    get(_target, name) {
      throw new Error(
        `Cannot access ${String(name)} on the server. You cannot dot into a temporary client reference from a server component. You can only pass the value through to the client.`,
      );
    },
  });
}

const nonStringMessages: ReadonlyArray<readonly [string, unknown]> = [
  ["a React temporary client reference proxy", createTemporaryClientReferenceLike()],
  ["a number", 42],
  ["an object", { text: "hi" }],
  ["an array", ["hi"]],
  ["the number 0", 0],
  ["false", false],
  ["null", null],
];

describe("getChatMessageLengthError with non-string input (OTTERCHAT-28, OTTERCHAT-1B)", () => {
  for (const [label, value] of nonStringMessages) {
    it(`returns a validation error instead of calling .trim() on ${label}`, () => {
      assert.equal(limits.getChatMessageLengthError(value), TYPE_ERROR);
    });
  }
});

describe("assertChatMessageLength (markChatPendingMessageAction input.message, OTTERCHAT-1T)", () => {
  for (const [label, value] of nonStringMessages) {
    it(`rejects ${label} with a clear validation error`, () => {
      assert.throws(() => limits.assertChatMessageLength(value), { message: TYPE_ERROR });
    });
  }

  it("rejects undefined as a required message", () => {
    assert.throws(() => limits.assertChatMessageLength(undefined), { message: TYPE_ERROR });
  });

  it("accepts a valid string", () => {
    assert.doesNotThrow(() => limits.assertChatMessageLength("hello"));
  });

  it("accepts a message of exactly 8000 characters", () => {
    assert.doesNotThrow(() => limits.assertChatMessageLength("a".repeat(8000)));
  });

  it("ignores surrounding whitespace when counting the 8000-character limit", () => {
    assert.doesNotThrow(() => limits.assertChatMessageLength(`  ${"a".repeat(8000)}  `));
  });

  it("rejects a message of 8001 characters with the length error", () => {
    assert.throws(() => limits.assertChatMessageLength("a".repeat(8001)), {
      message: TOO_LONG_ERROR,
    });
  });
});

describe("assertOptionalChatMessageLength (createChatAction pendingUserMessage, OTTERCHAT-28)", () => {
  for (const [label, value] of nonStringMessages) {
    it(`rejects ${label} as pendingUserMessage with a clear validation error`, () => {
      assert.throws(() => limits.assertOptionalChatMessageLength(value), { message: TYPE_ERROR });
    });
  }

  it("allows pendingUserMessage to be omitted", () => {
    assert.doesNotThrow(() => limits.assertOptionalChatMessageLength(undefined));
  });

  it("accepts an empty-string pendingUserMessage", () => {
    assert.doesNotThrow(() => limits.assertOptionalChatMessageLength(""));
  });

  it("accepts a pendingUserMessage of exactly 8000 characters", () => {
    assert.doesNotThrow(() => limits.assertOptionalChatMessageLength("a".repeat(8000)));
  });

  it("rejects a pendingUserMessage of 8001 characters with the length error", () => {
    assert.throws(() => limits.assertOptionalChatMessageLength("a".repeat(8001)), {
      message: TOO_LONG_ERROR,
    });
  });
});

describe("chat server actions validate untrusted message input before use", () => {
  const source = readFileSync(new URL("../app/actions/chat.ts", import.meta.url), "utf8");

  it("createChatAction validates any provided pendingUserMessage, not just truthy ones", () => {
    assert.match(source, /assertOptionalChatMessageLength\(\s*input\?\.pendingUserMessage\s*\)/);
    assert.doesNotMatch(source, /if\s*\(\s*input\?\.pendingUserMessage\s*\)/);
  });

  it("markChatPendingMessageAction validates input.message", () => {
    assert.match(source, /assertChatMessageLength\(\s*input\.message\s*\)/);
  });
});
