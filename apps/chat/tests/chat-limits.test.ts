import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import {
  assertChatMessageLength,
  ChatMessageTooLongError,
  getChatMessageLengthError,
  MAX_CHAT_MESSAGE_CHARS,
} from "../lib/chat/limits.ts";
import { dropExpectedErrors } from "../lib/sentry-filters.ts";

describe("assertChatMessageLength", () => {
  it("accepts a message at exactly the limit", () => {
    assert.doesNotThrow(() => assertChatMessageLength("a".repeat(MAX_CHAT_MESSAGE_CHARS)));
  });

  it("ignores surrounding whitespace when counting", () => {
    const message = `  ${"a".repeat(MAX_CHAT_MESSAGE_CHARS)}\n\n`;
    assert.equal(getChatMessageLengthError(message), null);
    assert.doesNotThrow(() => assertChatMessageLength(message));
  });

  it("counts code points, so emoji at the limit are accepted", () => {
    assert.doesNotThrow(() => assertChatMessageLength("🦦".repeat(MAX_CHAT_MESSAGE_CHARS)));
  });

  it("throws ChatMessageTooLongError for an over-limit message (OTTERCHAT-13)", () => {
    const message = "a".repeat(MAX_CHAT_MESSAGE_CHARS + 1);
    assert.throws(
      () => assertChatMessageLength(message),
      (error: unknown) =>
        error instanceof ChatMessageTooLongError &&
        error.name === "ChatMessageTooLongError" &&
        error.message === getChatMessageLengthError(message),
    );
  });
});

describe("dropExpectedErrors", () => {
  const event = { event_id: "abc" };

  it("drops the over-limit rejection thrown by the chat server actions", () => {
    let thrown: unknown;
    try {
      assertChatMessageLength("a".repeat(MAX_CHAT_MESSAGE_CHARS + 1));
    } catch (error) {
      thrown = error;
    }
    assert.equal(dropExpectedErrors(event, { originalException: thrown }), null);
  });

  it("matches by name so a copy from another bundle is still dropped", () => {
    const error = new Error("Messages must be 8,000 characters or fewer.");
    error.name = "ChatMessageTooLongError";
    assert.equal(dropExpectedErrors(event, { originalException: error }), null);
  });

  it("keeps real errors, plain Errors with the same message, and non-Error values", () => {
    assert.equal(dropExpectedErrors(event, { originalException: new TypeError("boom") }), event);
    assert.equal(
      dropExpectedErrors(event, {
        originalException: new Error("Messages must be 8,000 characters or fewer."),
      }),
      event,
    );
    assert.equal(dropExpectedErrors(event, { originalException: "string" }), event);
    assert.equal(dropExpectedErrors(event, {}), event);
  });

  it("is wired into the server Sentry config", () => {
    const source = readFileSync(new URL("../sentry.server.config.ts", import.meta.url), "utf8");
    assert.match(source, /beforeSend:\s*dropExpectedErrors/);
  });
});
