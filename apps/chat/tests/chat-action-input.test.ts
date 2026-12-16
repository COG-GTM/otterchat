import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  assertChatEvent,
  assertChatEventIndex,
  assertChatEvents,
  assertChatId,
  assertChatSession,
} from "../lib/chat/action-input.ts";

const declinedAuthorizationEvents = [
  {
    data: { outcome: "declined", reason: "skipped" },
    type: "authorization.completed",
  },
  {
    data: { wait: "next-user-message" },
    meta: { at: "2026-12-16T20:48:24.306Z" },
    type: "session.waiting",
  },
];

describe("assertChatEvents", () => {
  it("rejects null events with a clear error instead of a TypeError on .length (OTTERCHAT-21)", () => {
    assert.throws(() => assertChatEvents(null), {
      message: "Chat events must be an array.",
      name: "Error",
    });
  });

  it("rejects missing and non-array events", () => {
    for (const value of [undefined, "[]", 2, { length: 0 }]) {
      assert.throws(() => assertChatEvents(value), { message: "Chat events must be an array." });
    }
  });

  it("rejects arrays that contain malformed events", () => {
    for (const value of [[null], [{}], [{ type: 1 }], [declinedAuthorizationEvents[0], "x"]]) {
      assert.throws(() => assertChatEvents(value), { message: "Invalid chat event." });
    }
  });

  it("accepts the events the skip-authorization flow sends", () => {
    assert.doesNotThrow(() => assertChatEvents(declinedAuthorizationEvents));
  });

  it("accepts an empty array", () => {
    assert.doesNotThrow(() => assertChatEvents([]));
  });
});

describe("assertChatEvent", () => {
  it("rejects null and accepts a typed event", () => {
    assert.throws(() => assertChatEvent(null), { message: "Invalid chat event." });
    assert.doesNotThrow(() => assertChatEvent(declinedAuthorizationEvents[1]));
  });
});

describe("assertChatId", () => {
  it("rejects null, empty and non-string ids", () => {
    for (const value of [null, undefined, "", 42]) {
      assert.throws(() => assertChatId(value), { message: "Invalid chat id." });
    }
    assert.doesNotThrow(() => assertChatId("0b5ce474-5837-43d5-85cd-758a352ea3f1"));
  });
});

describe("assertChatEventIndex", () => {
  it("only accepts non-negative integers", () => {
    for (const value of [null, -1, 1.5, "0", Number.NaN]) {
      assert.throws(() => assertChatEventIndex(value), { message: "Invalid chat event index." });
    }
    assert.doesNotThrow(() => assertChatEventIndex(0));
    assert.doesNotThrow(() => assertChatEventIndex(7));
  });
});

describe("assertChatSession", () => {
  it("rejects null, arrays and primitives", () => {
    for (const value of [null, undefined, [], "session"]) {
      assert.throws(() => assertChatSession(value), { message: "Invalid chat session." });
    }
    assert.doesNotThrow(() => assertChatSession({ sessionId: null, streamIndex: 0 }));
  });
});
