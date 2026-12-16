import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  CLAIM_MAX_EVENTS,
  parseClaimAnonChatInput,
} from "../lib/chat/claim-input.ts";

const validInput = {
  events: [{ type: "message" }],
  session: {
    continuationToken: "token-1",
    sessionId: "session-1",
    streamIndex: 3,
  },
  title: "Hello",
};

const invalidChatData = { message: "Invalid chat data." };

describe("claimAnonChatAction input validation", () => {
  it("rejects null events instead of throwing TypeError (OTTERCHAT-1M)", () => {
    assert.throws(
      () => parseClaimAnonChatInput({ ...validInput, events: null }),
      invalidChatData,
    );
  });

  it("rejects non-array events instead of passing them to importChat (OTTERCHAT-1N)", () => {
    for (const events of [{}, { length: 1 }, "events", 1]) {
      assert.throws(
        () => parseClaimAnonChatInput({ ...validInput, events }),
        invalidChatData,
      );
    }
  });

  it("rejects a null title instead of throwing in createFallbackTitle (OTTERCHAT-1K)", () => {
    assert.throws(
      () => parseClaimAnonChatInput({ ...validInput, title: null }),
      invalidChatData,
    );
  });

  it("rejects a null or non-object session", () => {
    for (const session of [null, "session", []]) {
      assert.throws(
        () => parseClaimAnonChatInput({ ...validInput, session }),
        invalidChatData,
      );
    }
  });

  it("rejects a null input", () => {
    assert.throws(() => parseClaimAnonChatInput(null), invalidChatData);
  });

  it("rejects chats with more than CLAIM_MAX_EVENTS events", () => {
    assert.throws(
      () =>
        parseClaimAnonChatInput({
          ...validInput,
          events: Array.from({ length: CLAIM_MAX_EVENTS + 1 }, () => ({})),
        }),
      { message: "Chat is too large to claim." },
    );
  });

  it("accepts a valid payload unchanged", () => {
    assert.deepEqual(parseClaimAnonChatInput(validInput), validInput);
  });
});
