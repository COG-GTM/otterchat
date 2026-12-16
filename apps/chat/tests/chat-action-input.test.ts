import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import {
  INVALID_CHAT_ACTION_INPUT,
  appendChatEventInput,
  chatIdInput,
  chatSnapshotInput,
  createChatInput,
  markChatPendingMessageInput,
  parseChatActionInput,
  saveChatSessionStateInput,
} from "../lib/chat/action-input.ts";

const chatId = "c675d253-c838-4f5b-8c55-a57f04c10e8a";
const event = { type: "message", data: { text: "hi" } };
const session = { id: "session-1" };

function assertRejected(schema: Parameters<typeof parseChatActionInput>[0], input: unknown) {
  assert.throws(() => parseChatActionInput(schema, input), {
    message: INVALID_CHAT_ACTION_INPUT,
  });
}

describe("appendChatEventInput (OTTERCHAT-1F)", () => {
  it("rejects a null payload with a clear error instead of a TypeError", () => {
    assertRejected(appendChatEventInput, null);
    assertRejected(appendChatEventInput, undefined);
  });

  it("rejects a missing event (OTTERCHAT-1G: drizzle 'No values to set')", () => {
    assertRejected(appendChatEventInput, { chatId, eventIndex: 0 });
    assertRejected(appendChatEventInput, { chatId, event: null, eventIndex: 0 });
    assertRejected(appendChatEventInput, { chatId, event: [], eventIndex: 0 });
  });

  it("rejects a non-integer, negative, or out-of-int4-range eventIndex", () => {
    assertRejected(appendChatEventInput, { chatId, event, eventIndex: "0" });
    assertRejected(appendChatEventInput, { chatId, event, eventIndex: 1.5 });
    assertRejected(appendChatEventInput, { chatId, event, eventIndex: -1 });
    assertRejected(appendChatEventInput, { chatId, event, eventIndex: 2_147_483_648 });
  });

  it("rejects a missing, empty or non-string chatId", () => {
    assertRejected(appendChatEventInput, { event, eventIndex: 0 });
    assertRejected(appendChatEventInput, { chatId: "", event, eventIndex: 0 });
    assertRejected(appendChatEventInput, { chatId: 42, event, eventIndex: 0 });
  });

  it("accepts the payload the client sends", () => {
    assert.deepEqual(parseChatActionInput(appendChatEventInput, { chatId, event, eventIndex: 3 }), {
      chatId,
      event,
      eventIndex: 3,
    });
  });
});

describe("other chat server action inputs", () => {
  it("validates chat ids passed as bare arguments", () => {
    assert.equal(parseChatActionInput(chatIdInput, chatId), chatId);
    assertRejected(chatIdInput, null);
    assertRejected(chatIdInput, { chatId });
  });

  it("validates createChatAction input", () => {
    assert.equal(parseChatActionInput(createChatInput, undefined), undefined);
    assert.deepEqual(parseChatActionInput(createChatInput, { pendingUserMessage: "hi" }), {
      pendingUserMessage: "hi",
    });
    assertRejected(createChatInput, { pendingUserMessage: 123 });
  });

  it("validates markChatPendingMessageAction input (OTTERCHAT-1B: .trim is not a function)", () => {
    assert.deepEqual(parseChatActionInput(markChatPendingMessageInput, { chatId, message: "hi" }), {
      chatId,
      message: "hi",
    });
    assertRejected(markChatPendingMessageInput, null);
    assertRejected(markChatPendingMessageInput, { chatId, message: ["hi"] });
  });

  it("validates session and snapshot payloads", () => {
    assert.deepEqual(parseChatActionInput(saveChatSessionStateInput, { chatId, session }), {
      chatId,
      session,
    });
    assertRejected(saveChatSessionStateInput, { chatId, session: null });
    assert.deepEqual(parseChatActionInput(chatSnapshotInput, { chatId, events: [event], session }), {
      chatId,
      events: [event],
      session,
    });
    assertRejected(chatSnapshotInput, { chatId, events: null, session });
    assertRejected(chatSnapshotInput, { chatId, events: [null], session });
  });
});

describe("chat server actions wire in input validation", () => {
  const source = readFileSync(new URL("../app/actions/chat.ts", import.meta.url), "utf8");
  const actions = source
    .split("export async function ")
    .slice(1)
    .map((chunk) => ({ body: chunk, name: chunk.slice(0, chunk.indexOf("(")) }));

  const expectedSchemas: Record<string, string> = {
    appendChatEventAction: "appendChatEventInput",
    clearChatPendingMessageAction: "chatIdInput",
    createChatAction: "createChatInput",
    deleteChatAction: "chatIdInput",
    markChatPendingMessageAction: "markChatPendingMessageInput",
    saveChatSessionStateAction: "saveChatSessionStateInput",
    saveChatSnapshotAction: "chatSnapshotInput",
    skipChatAuthorizationAction: "chatSnapshotInput",
  };

  it("covers exactly the exported actions", () => {
    assert.deepEqual(actions.map((action) => action.name).sort(), Object.keys(expectedSchemas).sort());
  });

  for (const { body, name } of actions) {
    it(`${name} checks the viewer, then parses its raw input with its own schema before using it`, () => {
      const viewerAt = body.indexOf("await requireViewer();");
      const parseAt = body.indexOf("parseChatActionInput(");
      const firstLine = body.slice(0, body.indexOf("{\n"));
      const rawParam = firstLine.includes("rawInput") ? "rawInput" : "rawChatId";

      assert.ok(viewerAt >= 0, `${name} must call requireViewer`);
      assert.ok(parseAt > viewerAt, `${name} must validate input after requireViewer`);
      assert.ok(
        body.slice(parseAt).startsWith(`parseChatActionInput(${expectedSchemas[name]}, ${rawParam})`),
        `${name} must parse ${rawParam} with ${expectedSchemas[name]}`,
      );
      assert.equal(
        body.slice(body.indexOf("{\n"), parseAt).includes(`${rawParam}.`),
        false,
        `${name} must not read ${rawParam} before validating it`,
      );
    });
  }
});
