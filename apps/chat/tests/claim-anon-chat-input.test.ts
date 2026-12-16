import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { parseClaimAnonChatInput } from "../lib/chat/claim-input.ts";
import { createFallbackTitle, DEFAULT_CHAT_TITLE } from "../lib/chat/title.ts";

describe("createFallbackTitle", () => {
  it("returns the default title for a null title instead of throwing (OTTERCHAT-1K)", () => {
    assert.equal(createFallbackTitle(null), DEFAULT_CHAT_TITLE);
  });

  it("returns the default title for a numeric title instead of throwing", () => {
    assert.equal(createFallbackTitle(42), DEFAULT_CHAT_TITLE);
  });

  it("returns the default title for an object title instead of throwing", () => {
    assert.equal(createFallbackTitle({ text: "hi" }), DEFAULT_CHAT_TITLE);
  });

  it("returns the default title for empty or whitespace-only strings", () => {
    assert.equal(createFallbackTitle(""), DEFAULT_CHAT_TITLE);
    assert.equal(createFallbackTitle("   \n\t "), DEFAULT_CHAT_TITLE);
  });

  it("normalizes whitespace and strips markdown from a normal string title", () => {
    assert.equal(createFallbackTitle("  **Hello**\n  `world`  "), "Hello world");
  });
});

describe("parseClaimAnonChatInput", () => {
  const valid = {
    events: [],
    session: { id: "s1" },
    title: "My chat",
  };

  it("accepts a valid payload and returns its fields", () => {
    assert.deepEqual(parseClaimAnonChatInput(valid), valid);
  });

  it("rejects a null payload", () => {
    assert.throws(() => parseClaimAnonChatInput(null), /Invalid chat payload\./);
  });

  it("rejects a null title", () => {
    assert.throws(
      () => parseClaimAnonChatInput({ ...valid, title: null }),
      /Invalid chat payload\./,
    );
  });

  it("rejects a non-string title", () => {
    assert.throws(
      () => parseClaimAnonChatInput({ ...valid, title: 123 }),
      /Invalid chat payload\./,
    );
  });

  it("rejects null events", () => {
    assert.throws(
      () => parseClaimAnonChatInput({ ...valid, events: null }),
      /Invalid chat payload\./,
    );
  });

  it("rejects string events (non-array with a length)", () => {
    assert.throws(
      () => parseClaimAnonChatInput({ ...valid, events: "abc" }),
      /Invalid chat payload\./,
    );
  });

  it("rejects a null session", () => {
    assert.throws(
      () => parseClaimAnonChatInput({ ...valid, session: null }),
      /Invalid chat payload\./,
    );
  });
});
