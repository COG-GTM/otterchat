import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { DEFAULT_CHAT_TITLE, preparePendingUserMessage } from "../lib/chat/title.ts";

describe("preparePendingUserMessage", () => {
  it("strips NUL bytes that Postgres text columns reject (OTTERCHAT-1C)", () => {
    const { message, title } = preparePendingUserMessage("line1\r\nline2\u0000end");

    assert.equal(message, "line1\r\nline2end");
    assert.equal(title, "line1 line2end");
    assert.ok(!message?.includes("\u0000"));
    assert.ok(!title.includes("\u0000"));
  });

  it("treats a message of only NUL bytes and whitespace as empty", () => {
    assert.deepEqual(preparePendingUserMessage(" \u0000\u0000 \n"), {
      message: null,
      title: DEFAULT_CHAT_TITLE,
    });
  });

  it("returns the default title when no message is provided", () => {
    assert.deepEqual(preparePendingUserMessage(undefined), {
      message: null,
      title: DEFAULT_CHAT_TITLE,
    });
    assert.deepEqual(preparePendingUserMessage(""), {
      message: null,
      title: DEFAULT_CHAT_TITLE,
    });
  });

  it("keeps ordinary messages unchanged apart from trimming", () => {
    assert.deepEqual(preparePendingUserMessage("  Plan a trip to Lisbon  "), {
      message: "Plan a trip to Lisbon",
      title: "Plan a trip to Lisbon",
    });
  });
});
