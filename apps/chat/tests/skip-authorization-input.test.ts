import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { parseSkipChatAuthorizationInput } from "../lib/chat/skip-authorization-input.ts";

const declinedEvents = [
  {
    data: {
      authorization: { provider: "github" },
      name: "github",
      outcome: "declined",
      reason: "skipped",
      sequence: 1,
      stepIndex: 0,
      turnId: "turn-1",
    },
    type: "authorization.completed",
  },
  {
    data: { wait: "next-user-message" },
    meta: { at: "2026-12-16T21:14:58.759Z" },
    type: "session.waiting",
  },
];

const validInput = {
  chatId: "new-7a97f610-b80e-462b-9f4c-1f6ecb0ab75b",
  events: declinedEvents,
  session: { sessionId: null },
};

describe("parseSkipChatAuthorizationInput", () => {
  it("accepts the declined-authorization payload the chat UI sends", () => {
    const result = parseSkipChatAuthorizationInput(validInput);

    assert.equal(result.ok, true);
    assert.ok(result.ok);
    assert.equal(result.input.chatId, validInput.chatId);
    assert.deepEqual(result.input.events, declinedEvents);
    assert.deepEqual(result.input.session, validInput.session);
  });

  it("rejects an empty events array without throwing (OTTERCHAT-29)", () => {
    const result = parseSkipChatAuthorizationInput({ ...validInput, events: [] });

    assert.deepEqual(result, { error: "No authorization events to save.", ok: false });
  });

  for (const [label, events] of [
    ["null", null],
    ["undefined", undefined],
    ["a string", "authorization.completed"],
    ["an object", { length: 1 }],
    ["an array of non-events", [null, 1]],
  ] as const) {
    it(`rejects events that are ${label}`, () => {
      const result = parseSkipChatAuthorizationInput({ ...validInput, events });

      assert.deepEqual(result, { error: "No authorization events to save.", ok: false });
    });
  }

  it("rejects a missing or non-string chatId", () => {
    assert.equal(parseSkipChatAuthorizationInput({ ...validInput, chatId: "" }).ok, false);
    assert.equal(parseSkipChatAuthorizationInput({ ...validInput, chatId: 42 }).ok, false);
  });

  it("rejects a missing session and non-object payloads", () => {
    assert.equal(parseSkipChatAuthorizationInput({ ...validInput, session: null }).ok, false);
    assert.equal(parseSkipChatAuthorizationInput(null).ok, false);
    assert.equal(parseSkipChatAuthorizationInput("payload").ok, false);
  });
});
