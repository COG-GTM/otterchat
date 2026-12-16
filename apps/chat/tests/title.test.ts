import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { createFallbackTitle, DEFAULT_CHAT_TITLE } from "../lib/chat/title.ts";

describe("createFallbackTitle", () => {
  it("falls back to the default title when a claimed chat has a null title (OTTERCHAT-1K)", () => {
    assert.equal(createFallbackTitle(null), DEFAULT_CHAT_TITLE);
  });

  it("falls back to the default title for other non-string titles", () => {
    for (const value of [undefined, 42, {}, ["hi"], true]) {
      assert.equal(createFallbackTitle(value), DEFAULT_CHAT_TITLE);
    }
  });

  it("falls back to the default title when only whitespace or markdown remains", () => {
    assert.equal(createFallbackTitle("   "), DEFAULT_CHAT_TITLE);
    assert.equal(createFallbackTitle("**`#`**"), DEFAULT_CHAT_TITLE);
  });

  it("collapses whitespace and strips markdown from string titles", () => {
    assert.equal(createFallbackTitle("  **Plan**\n\n my  `trip` "), "Plan my trip");
  });

  it("truncates long titles to 72 characters", () => {
    const title = createFallbackTitle("a".repeat(100));
    assert.equal(title.length, 72);
    assert.ok(title.endsWith("..."));
  });
});
