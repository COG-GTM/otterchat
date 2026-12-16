import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  appendChatEventInputSchema,
  chatIdInputSchema,
  chatSnapshotInputSchema,
  createChatInputSchema,
  markChatPendingMessageInputSchema,
  parseChatActionInput,
} from "../lib/chat/action-input.ts";
import { assertChatMessageLength, MAX_CHAT_MESSAGE_CHARS } from "../lib/chat/limits.ts";

const invalidRequest = { message: "Invalid request." };

describe("markChatPendingMessageAction input (OTTERCHAT-1S, OTTERCHAT-1T)", () => {
  it("accepts the payload the chat client sends", () => {
    const input = { chatId: "b1d19d8c-1cd8-4baa-9b04-e85b8e85550f", message: "hello" };
    assert.deepEqual(parseChatActionInput(markChatPendingMessageInputSchema, input), input);
  });

  it("rejects a null payload with a validation error instead of a TypeError", () => {
    assert.throws(
      () => parseChatActionInput(markChatPendingMessageInputSchema, null),
      invalidRequest,
    );
  });

  it("rejects a non-string message", () => {
    for (const message of [null, 42, ["hi"], { text: "hi" }]) {
      assert.throws(
        () => parseChatActionInput(markChatPendingMessageInputSchema, { chatId: "c1", message }),
        invalidRequest,
      );
    }
  });

  it("rejects a missing or empty chatId", () => {
    assert.throws(
      () => parseChatActionInput(markChatPendingMessageInputSchema, { message: "hi" }),
      invalidRequest,
    );
    assert.throws(
      () => parseChatActionInput(markChatPendingMessageInputSchema, { chatId: "", message: "hi" }),
      invalidRequest,
    );
  });
});

describe("appendChatEventAction input (OTTERCHAT-1F)", () => {
  it("accepts a well-formed event and keeps the event object", () => {
    const event = { type: "text-delta", delta: "hi" };
    const parsed = parseChatActionInput(appendChatEventInputSchema, {
      chatId: "c1",
      event,
      eventIndex: 0,
    });
    assert.equal(parsed.event, event);
  });

  it("rejects null, a null event, and a bad eventIndex", () => {
    for (const input of [
      null,
      { chatId: "c1", event: null, eventIndex: 0 },
      { chatId: "c1", event: {}, eventIndex: -1 },
      { chatId: "c1", event: {}, eventIndex: "0" },
      { chatId: "c1", event: [], eventIndex: 0 },
      { chatId: "c1", event: {}, eventIndex: 2_147_483_648 },
    ]) {
      assert.throws(() => parseChatActionInput(appendChatEventInputSchema, input), invalidRequest);
    }
  });
});

describe("other chat action inputs", () => {
  it("rejects null snapshots and non-array events", () => {
    assert.throws(() => parseChatActionInput(chatSnapshotInputSchema, null), invalidRequest);
    assert.throws(
      () => parseChatActionInput(chatSnapshotInputSchema, { chatId: "c1", events: null, session: {} }),
      invalidRequest,
    );
  });

  it("rejects non-string chat ids", () => {
    assert.equal(parseChatActionInput(chatIdInputSchema, "c1"), "c1");
    assert.throws(() => parseChatActionInput(chatIdInputSchema, null), invalidRequest);
  });

  it("allows creating a chat with no input and rejects a non-string pending message", () => {
    assert.equal(parseChatActionInput(createChatInputSchema, undefined), undefined);
    assert.throws(
      () => parseChatActionInput(createChatInputSchema, { pendingUserMessage: 1 }),
      invalidRequest,
    );
  });
});

describe("assertChatMessageLength", () => {
  it("rejects non-string messages instead of throwing a TypeError", () => {
    for (const message of [null, undefined, 42, {}]) {
      assert.throws(() => assertChatMessageLength(message), invalidRequest);
    }
  });

  it("still enforces the length limit", () => {
    assert.doesNotThrow(() => assertChatMessageLength("x".repeat(MAX_CHAT_MESSAGE_CHARS)));
    assert.throws(() => assertChatMessageLength("x".repeat(MAX_CHAT_MESSAGE_CHARS + 1)));
  });
});
