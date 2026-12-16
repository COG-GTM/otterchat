import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { CLAIM_MAX_EVENTS, parseClaimAnonChatInput } from "../lib/anon-claim.ts";

const validInput = {
  events: [{ type: "message", data: { text: "hi" } }],
  session: { cursor: "abc" },
  title: "Hello",
};

describe("parseClaimAnonChatInput", () => {
  it("accepts a well-formed claim payload", () => {
    assert.deepEqual(parseClaimAnonChatInput(validInput), validInput);
  });

  it("accepts an empty events array", () => {
    assert.deepEqual(parseClaimAnonChatInput({ ...validInput, events: [] }).events, []);
  });

  // OTTERCHAT-1N: non-array `events` with a `length` slipped past the size check and
  // crashed importChat with `TypeError: b.map is not a function`.
  for (const [label, events] of [
    ["a string", "not-an-array"],
    ["an array-like object", { length: 1, 0: {} }],
    ["an object", {}],
    ["null", null],
    ["undefined", undefined],
    ["a number", 1],
  ] as const) {
    it(`rejects events that are ${label}`, () => {
      assert.throws(() => parseClaimAnonChatInput({ ...validInput, events }), {
        message: "Invalid chat to claim.",
      });
    });
  }

  it("rejects events containing non-object entries", () => {
    for (const entry of [null, "x", 1, []]) {
      assert.throws(() => parseClaimAnonChatInput({ ...validInput, events: [entry] }), {
        message: "Invalid chat to claim.",
      });
    }
  });

  it("rejects chats over the event limit", () => {
    const events = Array.from({ length: CLAIM_MAX_EVENTS + 1 }, () => ({}));
    assert.throws(() => parseClaimAnonChatInput({ ...validInput, events }), {
      message: "Chat is too large to claim.",
    });
  });

  it("rejects a missing or non-object session", () => {
    for (const session of [null, undefined, "s", 1, []]) {
      assert.throws(() => parseClaimAnonChatInput({ ...validInput, session }), {
        message: "Invalid chat to claim.",
      });
    }
  });

  it("rejects a non-string title", () => {
    for (const title of [null, undefined, 1, {}, []]) {
      assert.throws(() => parseClaimAnonChatInput({ ...validInput, title }), {
        message: "Invalid chat to claim.",
      });
    }
  });

  it("rejects a non-object payload", () => {
    for (const input of [null, undefined, "x", 1]) {
      assert.throws(() => parseClaimAnonChatInput(input), { message: "Invalid chat to claim." });
    }
  });
});
