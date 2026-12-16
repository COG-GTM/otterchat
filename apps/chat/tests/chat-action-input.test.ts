import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import { assertChatEventsInput } from "../lib/chat/action-input.ts";

const invalidEvents = { message: "Invalid chat events." };
const invalidChatId = { message: "Invalid chat id." };

describe("assertChatEventsInput", () => {
  it("rejects string events (truthy length but no .map, the OTTERCHAT-22 crash)", () => {
    assert.throws(() => assertChatEventsInput({ chatId: "chat-1", events: "abc" }), invalidEvents);
  });

  it("rejects an object with a numeric length property", () => {
    assert.throws(
      () => assertChatEventsInput({ chatId: "chat-1", events: { length: 2, 0: {}, 1: {} } }),
      invalidEvents,
    );
  });

  it("rejects null and undefined events", () => {
    assert.throws(() => assertChatEventsInput({ chatId: "chat-1", events: null }), invalidEvents);
    assert.throws(() => assertChatEventsInput({ chatId: "chat-1", events: undefined }), invalidEvents);
    assert.throws(() => assertChatEventsInput({ chatId: "chat-1" }), invalidEvents);
  });

  it("rejects a missing, empty or non-string chatId", () => {
    assert.throws(() => assertChatEventsInput({ chatId: 42, events: [] }), invalidChatId);
    assert.throws(() => assertChatEventsInput({ chatId: "", events: [] }), invalidChatId);
    assert.throws(() => assertChatEventsInput({ events: [] }), invalidChatId);
  });

  it("rejects a null or undefined input object", () => {
    assert.throws(() => assertChatEventsInput(null), invalidChatId);
    assert.throws(() => assertChatEventsInput(undefined), invalidChatId);
  });

  it("accepts a string chatId with an empty or populated events array", () => {
    assert.doesNotThrow(() => assertChatEventsInput({ chatId: "chat-1", events: [] }));
    assert.doesNotThrow(() =>
      assertChatEventsInput({ chatId: "chat-1", events: [{ type: "message" }, { type: "done" }] }),
    );
  });
});

describe("chat server actions validate events before any DB work", () => {
  const source = readFileSync(new URL("../app/actions/chat.ts", import.meta.url), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\/\/.*$/gm, "");

  for (const action of ["saveChatSnapshotAction", "skipChatAuthorizationAction"]) {
    it(`${action} calls assertChatEventsInput(input) before requireViewer()`, () => {
      const body = source.slice(source.indexOf(`export async function ${action}(`));
      const validateAt = body.indexOf("assertChatEventsInput(input)");
      const viewerAt = body.indexOf("requireViewer()");
      assert.ok(validateAt !== -1, `${action} must call assertChatEventsInput(input)`);
      assert.ok(validateAt < viewerAt, `${action} must validate input before requireViewer()`);
    });
  }
});
