import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

// Namespace import so each case fails on its own (instead of the whole file
// failing to link) if the helpers are ever removed.
import * as limits from "../lib/chat/limits.ts";

// Server actions are public POST endpoints: any JSON value can arrive where the
// TypeScript signature says `string`. These cases replay the malformed payloads
// behind Sentry OTTERCHAT-1D (falsy non-strings reaching createChat's
// `pendingUserMessage?.trim()`) and OTTERCHAT-1B (truthy non-strings reaching
// `message.trim()` in getChatMessageLengthError).
const notAString = { name: "Error", message: "pendingUserMessage must be a string." };

// Mirrors createChatAction -> createChat: validate, then `?.trim()` the result.
function createChatPendingMessage(value: unknown) {
  return limits.parseOptionalChatMessage(value, "pendingUserMessage")?.trim();
}

describe("createChatAction rejects non-string pendingUserMessage with a validation error, not a TypeError", () => {
  for (const [label, value] of [
    ["0 (OTTERCHAT-1D)", 0],
    ["false (OTTERCHAT-1D)", false],
  ] as const) {
    it(`falsy ${label} is rejected instead of reaching createChat's pendingUserMessage?.trim()`, () => {
      assert.throws(() => createChatPendingMessage(value), notAString);
    });
  }

  for (const [label, value] of [
    ["123 (OTTERCHAT-1B)", 123],
    ["[] (OTTERCHAT-1B)", []],
    ["{} (OTTERCHAT-1B)", {}],
    ["true", true],
  ] as const) {
    it(`truthy ${label} is rejected instead of reaching message.trim() in the length check`, () => {
      assert.throws(() => createChatPendingMessage(value), notAString);
    });
  }
});

describe("createChatAction still accepts valid or omitted pendingUserMessage", () => {
  it("passes a normal string through unchanged", () => {
    assert.equal(limits.parseOptionalChatMessage("hello otter", "pendingUserMessage"), "hello otter");
    assert.equal(createChatPendingMessage("  hello otter  "), "hello otter");
  });

  it("treats an omitted (undefined) or null pendingUserMessage as no message", () => {
    assert.equal(createChatPendingMessage(undefined), undefined);
    assert.equal(createChatPendingMessage(null), undefined);
  });

  it("passes an empty string through so createChat stores no pending message, as before", () => {
    assert.equal(limits.parseOptionalChatMessage("", "pendingUserMessage"), "");
    assert.equal(createChatPendingMessage(""), "");
  });

  it("still enforces the max length on string messages", () => {
    const tooLong = "a".repeat(limits.MAX_CHAT_MESSAGE_CHARS + 1);
    assert.throws(() => createChatPendingMessage(tooLong), /characters or fewer/);
  });
});

describe("markChatPendingMessageAction rejects non-string message with a validation error, not a TypeError", () => {
  for (const value of [undefined, null, 0, false, 123, [], {}]) {
    it(`rejects ${JSON.stringify(value) ?? "undefined"}`, () => {
      assert.throws(() => limits.parseChatMessage(value, "message"), {
        name: "Error",
        message: "message must be a string.",
      });
    });
  }

  it("passes a normal string through unchanged", () => {
    assert.equal(limits.parseChatMessage("hello otter", "message"), "hello otter");
  });
});

describe("chat server actions validate message types at the boundary", () => {
  const source = readFileSync(new URL("../app/actions/chat.ts", import.meta.url), "utf8");

  it("createChatAction passes input.pendingUserMessage through parseOptionalChatMessage and forwards the result to createChat", () => {
    assert.match(
      source,
      /const pendingUserMessage = parseOptionalChatMessage\(\s*input\?\.pendingUserMessage\s*,\s*"pendingUserMessage"\s*,?\s*\);\s*return createChat\(viewer\.id, \{ pendingUserMessage \}\);/,
    );
    assert.doesNotMatch(source, /pendingUserMessage:\s*input\?\.pendingUserMessage/);
  });

  it("markChatPendingMessageAction passes input.message through parseChatMessage and forwards the result to markChatPendingMessage", () => {
    assert.match(
      source,
      /const message = parseChatMessage\(\s*input\.message\s*,\s*"message"\s*\);\s*return markChatPendingMessage\(\{\s*chatId: input\.chatId,\s*message,/,
    );
    assert.doesNotMatch(source, /message:\s*input\.message/);
  });
});
