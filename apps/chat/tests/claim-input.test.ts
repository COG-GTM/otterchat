import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { CLAIM_MAX_EVENTS, parseClaimAnonChatInput } from "../lib/chat/claim-input.ts";

const validInput = {
  events: [{ type: "message", text: "hi" }],
  session: { id: "session-1" },
  title: "Hello",
};

describe("parseClaimAnonChatInput", () => {
  it("accepts a well-formed anonymous chat payload", () => {
    assert.deepEqual(parseClaimAnonChatInput(validInput), validInput);
  });

  it("accepts an empty events array", () => {
    assert.deepEqual(parseClaimAnonChatInput({ ...validInput, events: [] }).events, []);
  });

  it("rejects events: null instead of crashing on .length (OTTERCHAT-1M)", () => {
    assert.throws(
      () => parseClaimAnonChatInput({ ...validInput, events: null }),
      { message: "Invalid chat payload." },
    );
  });

  it("rejects non-array events with a length before they reach importChat (OTTERCHAT-1N)", () => {
    for (const events of ["abc", { length: 1 }, 5, undefined]) {
      assert.throws(() => parseClaimAnonChatInput({ ...validInput, events }), {
        message: "Invalid chat payload.",
      });
    }
  });

  it("rejects non-object events", () => {
    assert.throws(() => parseClaimAnonChatInput({ ...validInput, events: [null] }), {
      message: "Invalid chat payload.",
    });
  });

  it("rejects a missing session or non-string title", () => {
    assert.throws(() => parseClaimAnonChatInput({ ...validInput, session: null }), {
      message: "Invalid chat payload.",
    });
    assert.throws(() => parseClaimAnonChatInput({ ...validInput, title: null }), {
      message: "Invalid chat payload.",
    });
  });

  it("rejects a null or non-object payload", () => {
    assert.throws(() => parseClaimAnonChatInput(null), { message: "Invalid chat payload." });
    assert.throws(() => parseClaimAnonChatInput("x"), { message: "Invalid chat payload." });
  });

  it("caps the number of claimed events", () => {
    const events = Array.from({ length: CLAIM_MAX_EVENTS + 1 }, () => ({ type: "message" }));
    assert.throws(() => parseClaimAnonChatInput({ ...validInput, events }), {
      message: "Chat is too large to claim.",
    });
    assert.throws(
      () => parseClaimAnonChatInput({ ...validInput, events: [...events, null] }),
      { message: "Chat is too large to claim." },
    );
    const atLimit = events.slice(0, CLAIM_MAX_EVENTS);
    assert.equal(parseClaimAnonChatInput({ ...validInput, events: atLimit }).events.length, CLAIM_MAX_EVENTS);
  });
});
