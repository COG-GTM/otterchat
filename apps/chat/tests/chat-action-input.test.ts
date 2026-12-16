import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import {
  INVALID_REQUEST_MESSAGE,
  parseAppendChatEventInput,
  parseChatEventsInput,
  parseChatId,
  parseChatSessionInput,
  parseCreateChatInput,
  parsePendingMessageInput,
} from "../lib/chat/action-input.ts";

const invalidRequest = { message: INVALID_REQUEST_MESSAGE };
const session = { status: "idle" };
const event = { type: "text-delta", delta: "hi" };

// Payload shapes seen in Sentry OTTERCHAT-21 / -1Y / -1F / -1B / -22 / -1N.
describe("parseChatEventsInput (skipChatAuthorizationAction, saveChatSnapshotAction)", () => {
  it("rejects events: null with Invalid request instead of a .length TypeError (OTTERCHAT-21)", () => {
    assert.throws(() => parseChatEventsInput({ chatId: "c1", events: null, session }), invalidRequest);
  });

  it("rejects events: undefined with Invalid request (OTTERCHAT-21, OTTERCHAT-1Y)", () => {
    assert.throws(() => parseChatEventsInput({ chatId: "c1", session }), invalidRequest);
    assert.throws(
      () => parseChatEventsInput({ chatId: "c1", events: undefined, session }),
      invalidRequest,
    );
  });

  it("rejects non-array events such as strings and objects (b.map is not a function)", () => {
    for (const events of ["abc", 42, { 0: event, length: 1 }]) {
      assert.throws(() => parseChatEventsInput({ chatId: "c1", events, session }), invalidRequest);
    }
  });

  it("does not reject stored history because of individual event entries", () => {
    const input = { chatId: "c1", events: [event, null, "legacy"], session };
    assert.equal(parseChatEventsInput(input), input);
  });

  it("rejects a null/non-string chatId (OTTERCHAT-1F)", () => {
    for (const chatId of [null, undefined, 123, "", { id: "c1" }]) {
      assert.throws(() => parseChatEventsInput({ chatId, events: [event], session }), invalidRequest);
    }
  });

  it("rejects a missing or null session", () => {
    assert.throws(() => parseChatEventsInput({ chatId: "c1", events: [event] }), invalidRequest);
    assert.throws(
      () => parseChatEventsInput({ chatId: "c1", events: [event], session: null }),
      invalidRequest,
    );
  });

  it("rejects a null or non-object input", () => {
    for (const input of [null, undefined, "c1", []]) {
      assert.throws(() => parseChatEventsInput(input), invalidRequest);
    }
  });

  it("accepts a valid payload (including an empty events array) and returns it unchanged", () => {
    const valid = { chatId: "c1", events: [event], session };
    assert.equal(parseChatEventsInput(valid), valid);
    assert.deepEqual(parseChatEventsInput({ chatId: "c1", events: [], session }), {
      chatId: "c1",
      events: [],
      session,
    });
  });
});

describe("parsePendingMessageInput (markChatPendingMessageAction)", () => {
  it("rejects a non-string message instead of throwing a.trim is not a function (OTTERCHAT-1B)", () => {
    for (const message of [null, undefined, 42, ["hi"], { text: "hi" }]) {
      assert.throws(() => parsePendingMessageInput({ chatId: "c1", message }), invalidRequest);
    }
  });

  it("rejects a non-string chatId", () => {
    assert.throws(() => parsePendingMessageInput({ chatId: null, message: "hi" }), invalidRequest);
  });

  it("accepts a valid payload", () => {
    const valid = { chatId: "c1", message: "hello" };
    assert.equal(parsePendingMessageInput(valid), valid);
  });
});

describe("parseCreateChatInput (createChatAction)", () => {
  it("rejects a non-string pendingUserMessage", () => {
    assert.throws(() => parseCreateChatInput({ pendingUserMessage: 42 }), invalidRequest);
    assert.throws(() => parseCreateChatInput({ pendingUserMessage: ["hi"] }), invalidRequest);
  });

  it("accepts no input, an empty object, and a string pendingUserMessage", () => {
    assert.equal(parseCreateChatInput(undefined), undefined);
    assert.deepEqual(parseCreateChatInput({}), {});
    assert.deepEqual(parseCreateChatInput({ pendingUserMessage: "hi" }), {
      pendingUserMessage: "hi",
    });
  });
});

describe("parseAppendChatEventInput (appendChatEventAction)", () => {
  it("rejects a null event and a non-integer or negative eventIndex", () => {
    assert.throws(
      () => parseAppendChatEventInput({ chatId: "c1", event: null, eventIndex: 0 }),
      invalidRequest,
    );
    for (const eventIndex of [null, "1", 1.5, -1]) {
      assert.throws(
        () => parseAppendChatEventInput({ chatId: "c1", event, eventIndex }),
        invalidRequest,
      );
    }
  });

  it("accepts a valid payload", () => {
    const valid = { chatId: "c1", event, eventIndex: 3 };
    assert.equal(parseAppendChatEventInput(valid), valid);
  });
});

describe("parseChatSessionInput (saveChatSessionStateAction)", () => {
  it("rejects a null session or chatId", () => {
    assert.throws(() => parseChatSessionInput({ chatId: "c1", session: null }), invalidRequest);
    assert.throws(() => parseChatSessionInput({ chatId: null, session }), invalidRequest);
  });

  it("accepts a valid payload", () => {
    const valid = { chatId: "c1", session };
    assert.equal(parseChatSessionInput(valid), valid);
  });
});

describe("parseChatId (clearChatPendingMessageAction, deleteChatAction)", () => {
  it("rejects null, undefined, empty, and non-string chat ids", () => {
    for (const chatId of [null, undefined, "", 1, { id: "c1" }]) {
      assert.throws(() => parseChatId(chatId), invalidRequest);
    }
  });

  it("accepts a non-empty string chat id", () => {
    assert.equal(parseChatId("c1"), "c1");
  });
});

describe("chat server actions validate input before doing any work", () => {
  const source = readFileSync(new URL("../app/actions/chat.ts", import.meta.url), "utf8");
  const expected = {
    appendChatEventAction: "parseAppendChatEventInput(rawInput)",
    clearChatPendingMessageAction: "parseChatId(rawChatId)",
    createChatAction: "parseCreateChatInput(rawInput)",
    deleteChatAction: "parseChatId(rawChatId)",
    markChatPendingMessageAction: "parsePendingMessageInput(rawInput)",
    saveChatSessionStateAction: "parseChatSessionInput(rawInput)",
    saveChatSnapshotAction: "parseChatEventsInput(rawInput)",
    skipChatAuthorizationAction: "parseChatEventsInput(rawInput)",
  } as const;

  const exported = [...source.matchAll(/export async function (\w+)\(/g)].map((match) => match[1]);

  it("covers every exported server action", () => {
    assert.deepEqual(exported.sort(), Object.keys(expected).sort());
  });

  for (const [action, call] of Object.entries(expected)) {
    it(`${action} calls ${call} as its first statement`, () => {
      const start = source.indexOf(`export async function ${action}(`);
      const bodyStart = source.indexOf(") {\n", start) + 4;
      const firstStatement = source.slice(bodyStart, source.indexOf("\n", bodyStart)).trim();
      assert.match(firstStatement, new RegExp(`=\\s*${call.replace(/[()]/g, "\\$&")};$`));
    });
  }
});
