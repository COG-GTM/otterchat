import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { normalizeUserMessageText, stripNulChars } from "../lib/chat/message-text.ts";
import { createFallbackTitle, DEFAULT_CHAT_TITLE } from "../lib/chat/title.ts";

// OTTERCHAT-1C: Neon rejects U+0000 in text columns with
// `invalid byte sequence for encoding "UTF8": 0x00`.
describe("NUL characters in chat text persisted to Postgres", () => {
  it("removes NUL from a first message so chat.pending_user_message is insertable", () => {
    const pending = normalizeUserMessageText("hello\u0000 world\u0000");

    assert.equal(pending, "hello world");
    assert.ok(!pending.includes("\u0000"));
  });

  it("removes NUL from the fallback title derived from a first message", () => {
    const title = createFallbackTitle("hello\u0000 world");

    assert.equal(title, "hello world");
    assert.ok(!title.includes("\u0000"));
  });

  it("treats a message of only NUL characters as empty and falls back to the default title", () => {
    assert.equal(normalizeUserMessageText("\u0000\u0000\u0000"), "");
    assert.equal(createFallbackTitle("\u0000\u0000\u0000"), DEFAULT_CHAT_TITLE);
  });

  it("treats NUL mixed only with whitespace as empty", () => {
    assert.equal(normalizeUserMessageText(" \u0000\n\t\u0000 "), "");
    assert.equal(createFallbackTitle(" \u0000\n\t\u0000 "), DEFAULT_CHAT_TITLE);
  });

  it("trims whitespace exposed by stripping leading/trailing NUL and collapses it in titles", () => {
    assert.equal(normalizeUserMessageText("\u0000  hi there \u0000"), "hi there");
    assert.equal(createFallbackTitle("a\u0000 \u0000 b"), "a b");
  });

  it("removes NUL before truncating long titles so the title never contains NUL", () => {
    const title = createFallbackTitle(`${"x\u0000".repeat(100)}`);

    assert.ok(!title.includes("\u0000"));
    assert.equal(title, `${"x".repeat(69)}...`);
  });

  it("leaves text without NUL unchanged apart from existing trimming", () => {
    assert.equal(stripNulChars("Plan a trip to Lisbon 🐟"), "Plan a trip to Lisbon 🐟");
    assert.equal(normalizeUserMessageText("  Plan a trip\nto Lisbon  "), "Plan a trip\nto Lisbon");
    assert.equal(createFallbackTitle("Plan a **trip** to Lisbon"), "Plan a trip to Lisbon");
  });

  it("returns an empty string when no message was provided", () => {
    assert.equal(normalizeUserMessageText(undefined), "");
  });
});
