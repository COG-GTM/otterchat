import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import {
  INVALID_SESSION_STATE_ERROR,
  parseSessionStateInput,
} from "../lib/chat/session-state-input.ts";

const invalid = { message: INVALID_SESSION_STATE_ERROR };

describe("parseSessionStateInput (OTTERCHAT-1W)", () => {
  it("rejects a request whose session is undefined instead of reaching drizzle's 'No values to set'", () => {
    assert.throws(() => parseSessionStateInput({ chatId: "chat-1", session: undefined }), invalid);
    assert.throws(() => parseSessionStateInput({ chatId: "chat-1" }), invalid);
  });

  it("rejects a null or missing input object", () => {
    assert.throws(() => parseSessionStateInput(null), invalid);
    assert.throws(() => parseSessionStateInput(undefined), invalid);
  });

  it("rejects a null or non-object session", () => {
    for (const session of [null, "session", 42, true, []]) {
      assert.throws(() => parseSessionStateInput({ chatId: "chat-1", session }), invalid);
    }
  });

  it("rejects a missing, empty, or non-string chatId", () => {
    const session = { sessionId: "s-1", streamIndex: 0 };
    for (const chatId of [undefined, null, "", 123, {}]) {
      assert.throws(() => parseSessionStateInput({ chatId, session }), invalid);
    }
  });

  it("accepts a valid session state and returns it unchanged", () => {
    const input = {
      chatId: "chat-1",
      session: { continuationToken: "tok", sessionId: "s-1", streamIndex: 3 },
    };
    assert.deepEqual(parseSessionStateInput(input), input);
  });

  it("accepts a session without a continuation token or sessionId", () => {
    const tokenless = { chatId: "chat-1", session: { sessionId: "s-1", streamIndex: 0 } };
    assert.deepEqual(parseSessionStateInput(tokenless), tokenless);

    const explicitUndefined = {
      chatId: "chat-1",
      session: { continuationToken: undefined, sessionId: "s-1", streamIndex: 0 },
    };
    assert.deepEqual(parseSessionStateInput(explicitUndefined), explicitUndefined);

    const minimal = { chatId: "chat-1", session: { streamIndex: 0 } };
    assert.deepEqual(parseSessionStateInput(minimal), minimal);
  });
});

describe("saveChatSessionStateAction validates input before touching the DB", () => {
  it("calls parseSessionStateInput before requireViewer/saveChatSessionState", () => {
    const source = readFileSync(new URL("../app/actions/chat.ts", import.meta.url), "utf8");
    const body = source.slice(source.indexOf("export async function saveChatSessionStateAction"));
    const parseAt = body.indexOf("parseSessionStateInput(input)");
    assert.ok(parseAt !== -1, "saveChatSessionStateAction must call parseSessionStateInput(input)");
    assert.ok(parseAt < body.indexOf("requireViewer()"));
    assert.ok(parseAt < body.indexOf("saveChatSessionState({"));
  });
});
