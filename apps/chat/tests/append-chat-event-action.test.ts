import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import type { HandleMessageStreamEvent } from "eve/client";

import { parseAppendChatEventInput } from "../lib/chat/events.ts";

const VALID_EVENT = { type: "session.completed" } as HandleMessageStreamEvent;

describe("parseAppendChatEventInput", () => {
  it("appendChatEventAction rejects a null payload instead of throwing TypeError", () => {
    assert.throws(
      () => parseAppendChatEventInput(null),
      (err: unknown) =>
        err instanceof Error &&
        !(err instanceof TypeError) &&
        err.message === "Invalid chat event.",
    );
  });

  it("rejects an undefined or non-object payload", () => {
    for (const payload of [undefined, "chat-1", 42, true, []]) {
      assert.throws(() => parseAppendChatEventInput(payload), {
        name: "Error",
        message: "Invalid chat event.",
      });
    }
  });

  it("rejects a missing, empty, or non-string chatId", () => {
    for (const chatId of [undefined, null, "", "   ", 123, {}]) {
      assert.throws(
        () =>
          parseAppendChatEventInput({
            chatId,
            event: VALID_EVENT,
            eventIndex: 0,
          }),
        { name: "Error", message: "Invalid chat event." },
      );
    }
  });

  it("rejects a null, missing, or non-object event", () => {
    for (const event of [null, undefined, "text", 0, false, []]) {
      assert.throws(
        () =>
          parseAppendChatEventInput({
            chatId: "chat-123",
            event,
            eventIndex: 0,
          }),
        { name: "Error", message: "Invalid chat event." },
      );
    }
  });

  it("rejects a missing, non-integer, negative, or out-of-range eventIndex", () => {
    for (const eventIndex of [
      undefined,
      null,
      "0",
      NaN,
      Infinity,
      -1,
      1.5,
      2_147_483_648,
    ]) {
      assert.throws(
        () =>
          parseAppendChatEventInput({
            chatId: "chat-123",
            event: VALID_EVENT,
            eventIndex,
          }),
        { name: "Error", message: "Invalid chat event." },
      );
    }
  });

  it("accepts a valid appendChatEventAction payload", () => {
    const result = parseAppendChatEventInput({
      chatId: "chat-123",
      event: VALID_EVENT,
      eventIndex: 0,
    });

    assert.deepEqual(result, {
      chatId: "chat-123",
      event: VALID_EVENT,
      eventIndex: 0,
    });
  });
});

describe("appendChatEventAction validates input before touching auth or the DB", () => {
  it("calls parseAppendChatEventInput first inside appendChatEventAction", () => {
    const source = readFileSync(
      new URL("../app/actions/chat.ts", import.meta.url),
      "utf8",
    );

    assert.match(
      source,
      /import\s*\{[^}]*\bparseAppendChatEventInput\b[^}]*\}\s*from\s*["']@\/lib\/chat\/events["']/,
      "app/actions/chat.ts must import parseAppendChatEventInput from @/lib/chat/events",
    );

    const actionMatch = source.match(
      /export\s+async\s+function\s+appendChatEventAction\s*\([^)]*\)\s*\{([\s\S]*?)\n\}/,
    );
    assert.ok(actionMatch, "appendChatEventAction definition not found");

    const body = actionMatch[1];
    const parseIndex = body.indexOf("parseAppendChatEventInput(input)");
    const viewerIndex = body.indexOf("requireViewer()");
    const dbIndex = body.indexOf("appendChatEvent(");

    assert.notEqual(parseIndex, -1, "appendChatEventAction must call parseAppendChatEventInput(input)");
    assert.notEqual(viewerIndex, -1, "appendChatEventAction must call requireViewer()");
    assert.notEqual(dbIndex, -1, "appendChatEventAction must call appendChatEvent(...)");
    assert.ok(
      parseIndex < viewerIndex && parseIndex < dbIndex,
      "parseAppendChatEventInput(input) must run before requireViewer() and appendChatEvent()",
    );
  });
});
