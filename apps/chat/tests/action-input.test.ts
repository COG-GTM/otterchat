import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  actionInputSchemas,
  INVALID_ACTION_INPUT_ERROR,
  parseActionInput,
} from "../lib/chat/action-input.ts";

const invalid = { message: INVALID_ACTION_INPUT_ERROR };
const session = { status: "idle" };
const event = { type: "text-delta", delta: "hi" };

describe("server action input validation (OTTERCHAT-19)", () => {
  it("rejects null events instead of throwing a TypeError on .length", () => {
    assert.throws(
      () => parseActionInput(actionInputSchemas.chatSnapshot, { chatId: "c1", events: null, session }),
      invalid,
    );
    assert.throws(
      () => parseActionInput(actionInputSchemas.claimAnonChat, { events: null, session, title: "t" }),
      invalid,
    );
  });

  it("rejects non-array, non-object and missing payloads", () => {
    const bad = [null, undefined, "x", 1, [], { chatId: "c1", events: "nope", session }];

    for (const input of bad) {
      assert.throws(() => parseActionInput(actionInputSchemas.chatSnapshot, input), invalid);
    }

    assert.throws(
      () => parseActionInput(actionInputSchemas.chatSnapshot, { chatId: "c1", events: [null], session }),
      invalid,
    );
    assert.throws(
      () => parseActionInput(actionInputSchemas.chatSnapshot, { chatId: "c1", events: [], session: null }),
      invalid,
    );
  });

  it("rejects non-string messages, titles and chat ids", () => {
    assert.throws(
      () => parseActionInput(actionInputSchemas.markChatPendingMessage, { chatId: "c1", message: null }),
      invalid,
    );
    assert.throws(
      () => parseActionInput(actionInputSchemas.markChatPendingMessage, { chatId: "c1", message: ["a"] }),
      invalid,
    );
    assert.throws(
      () => parseActionInput(actionInputSchemas.claimAnonChat, { events: [], session, title: 7 }),
      invalid,
    );
    assert.throws(
      () => parseActionInput(actionInputSchemas.createChat, { pendingUserMessage: { trim: 1 } }),
      invalid,
    );
    for (const chatId of [null, "", 42, {}]) {
      assert.throws(() => parseActionInput(actionInputSchemas.chatId, chatId), invalid);
    }
  });

  it("rejects bad event indexes", () => {
    for (const eventIndex of [null, -1, 1.5, "0"]) {
      assert.throws(
        () => parseActionInput(actionInputSchemas.appendChatEvent, { chatId: "c1", event, eventIndex }),
        invalid,
      );
    }
  });

  it("passes valid payloads through unchanged", () => {
    const snapshot = { chatId: "c1", events: [event], session };
    const parsed = parseActionInput(actionInputSchemas.chatSnapshot, snapshot);

    assert.deepEqual(parsed, snapshot);
    assert.equal(parsed.events[0], event);
    assert.equal(parsed.session, session);

    assert.deepEqual(
      parseActionInput(actionInputSchemas.claimAnonChat, { events: [], session, title: "Hello" }),
      { events: [], session, title: "Hello" },
    );
    assert.deepEqual(
      parseActionInput(actionInputSchemas.appendChatEvent, { chatId: "c1", event, eventIndex: 0 }),
      { chatId: "c1", event, eventIndex: 0 },
    );
    assert.equal(parseActionInput(actionInputSchemas.createChat, undefined), undefined);
    assert.deepEqual(parseActionInput(actionInputSchemas.createChat, {}), {});
    assert.deepEqual(
      parseActionInput(actionInputSchemas.createChat, { pendingUserMessage: "hi" }),
      { pendingUserMessage: "hi" },
    );
  });
});
