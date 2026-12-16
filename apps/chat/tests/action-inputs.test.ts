import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  INVALID_ACTION_INPUT_ERROR,
  chatEventInputSchema,
  chatEventsInputSchema,
  chatIdSchema,
  chatMessageInputSchema,
  chatSessionInputSchema,
  createChatInputSchema,
  parseActionInput,
} from "../lib/chat/action-inputs.ts";


const chatId = "4599f68d-119b-4930-a098-271a11ceddbe";
const session = { sessionId: "session-1", streamIndex: 3 };
const events = [
  { data: { outcome: "declined", reason: "skipped" }, type: "authorization.completed" },
  { data: { wait: "next-user-message" }, meta: { at: "2026-12-16T20:48:27.000Z" }, type: "session.waiting" },
];
const invalid = { message: INVALID_ACTION_INPUT_ERROR };

describe("chatEventsInputSchema (saveChatSnapshotAction / skipChatAuthorizationAction)", () => {
  it("accepts the event arrays the chat UI sends and keeps every event field", () => {
    const parsed = parseActionInput(chatEventsInputSchema, { chatId, events, session });

    assert.equal(parsed.chatId, chatId);
    assert.deepEqual(parsed.events, events);
    assert.deepEqual(parsed.session, session);
  });

  it("accepts stored events without a string `type` so older chats can still be snapshotted", () => {
    const legacyEvents = [{ data: {} }, ...events];

    assert.deepEqual(parseActionInput(chatEventsInputSchema, { chatId, events: legacyEvents, session }).events, legacyEvents);
  });

  it("accepts an empty event array", () => {
    assert.deepEqual(parseActionInput(chatEventsInputSchema, { chatId, events: [], session }).events, []);
  });

  it("rejects non-array events instead of throwing `events.map is not a function` (OTTERCHAT-22, OTTERCHAT-1N)", () => {
    for (const badEvents of [{ 0: events[0] }, "events", 1, true, { length: 1 }]) {
      assert.throws(() => parseActionInput(chatEventsInputSchema, { chatId, events: badEvents, session }), invalid);
    }
  });

  it("rejects null or missing events instead of throwing on `events.length` (OTTERCHAT-21)", () => {
    assert.throws(() => parseActionInput(chatEventsInputSchema, { chatId, events: null, session }), invalid);
    assert.throws(() => parseActionInput(chatEventsInputSchema, { chatId, session }), invalid);
  });

  it("rejects arrays containing non-event entries", () => {
    assert.throws(() => parseActionInput(chatEventsInputSchema, { chatId, events: [null], session }), invalid);
    assert.throws(() => parseActionInput(chatEventsInputSchema, { chatId, events: ["x"], session }), invalid);
  });

  it("rejects a null input, a missing chatId, or a non-object session", () => {
    assert.throws(() => parseActionInput(chatEventsInputSchema, null), invalid);
    assert.throws(() => parseActionInput(chatEventsInputSchema, { events, session }), invalid);
    assert.throws(() => parseActionInput(chatEventsInputSchema, { chatId, events, session: null }), invalid);
    assert.throws(() => parseActionInput(chatEventsInputSchema, { chatId, events, session: [] }), invalid);
  });
});

describe("other chat server action inputs", () => {
  it("validates appendChatEventAction input", () => {
    assert.deepEqual(parseActionInput(chatEventInputSchema, { chatId, event: events[0], eventIndex: 0 }), {
      chatId,
      event: events[0],
      eventIndex: 0,
    });
    assert.throws(() => parseActionInput(chatEventInputSchema, { chatId, event: null, eventIndex: 0 }), invalid);
    assert.throws(() => parseActionInput(chatEventInputSchema, { chatId, event: events[0], eventIndex: -1 }), invalid);
    assert.throws(() => parseActionInput(chatEventInputSchema, { chatId, event: events[0], eventIndex: 1.5 }), invalid);
  });

  it("validates markChatPendingMessageAction input", () => {
    assert.deepEqual(parseActionInput(chatMessageInputSchema, { chatId, message: "hi" }), { chatId, message: "hi" });
    assert.throws(() => parseActionInput(chatMessageInputSchema, { chatId, message: 42 }), invalid);
    assert.throws(() => parseActionInput(chatMessageInputSchema, null), invalid);
  });

  it("validates saveChatSessionStateAction input", () => {
    assert.deepEqual(parseActionInput(chatSessionInputSchema, { chatId, session }), { chatId, session });
    assert.throws(() => parseActionInput(chatSessionInputSchema, { chatId, session: "x" }), invalid);
  });

  it("validates chat ids and createChatAction input", () => {
    assert.equal(parseActionInput(chatIdSchema, chatId), chatId);
    assert.throws(() => parseActionInput(chatIdSchema, null), invalid);
    assert.throws(() => parseActionInput(chatIdSchema, ""), invalid);
    assert.equal(parseActionInput(createChatInputSchema, undefined), undefined);
    assert.deepEqual(parseActionInput(createChatInputSchema, { pendingUserMessage: "hi" }), { pendingUserMessage: "hi" });
    assert.throws(() => parseActionInput(createChatInputSchema, { pendingUserMessage: 1 }), invalid);
  });
});
