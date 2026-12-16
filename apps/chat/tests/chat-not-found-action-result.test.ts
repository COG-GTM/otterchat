import assert from "node:assert/strict";
import { register } from "node:module";
import { beforeEach, describe, it } from "node:test";

import type { HandleMessageStreamEvent, SessionState } from "eve/client";
import { fakeServer } from "./support/fake-server-deps.ts";

register("./support/app-module-hooks.ts", import.meta.url);

const actions = await import("../app/actions/chat.ts");
const client = await import("../lib/chat/persistence-client.ts");

const NOT_FOUND = { ok: false, error: "not_found" };
const event = { type: "session.completed" } as unknown as HandleMessageStreamEvent;
const session = {} as SessionState;

// The ownership guard (`where chat.id = ? and chat.userId = ?`) matches no rows
// both for a chat owned by someone else and for a chat id that doesn't exist.
const unownedChats = [
  ["owned by another user", "chat_owned_by_viewer_b"],
  ["that does not exist", "chat_does_not_exist"],
] as const;

const notFoundActionCalls = {
  appendChatEventAction: (chatId: string) =>
    actions.appendChatEventAction({ chatId, event, eventIndex: 0 }),
  markChatPendingMessageAction: (chatId: string) =>
    actions.markChatPendingMessageAction({ chatId, message: "hello" }),
  saveChatSnapshotAction: (chatId: string) =>
    actions.saveChatSnapshotAction({ chatId, events: [event], session }),
  skipChatAuthorizationAction: (chatId: string) =>
    actions.skipChatAuthorizationAction({ chatId, events: [event], session }),
};

function ownedChatRows(chatId: string) {
  const updatedAt = new Date("2026-12-16T20:00:00.000Z");

  return {
    select: [{ eventIndex: 2, id: chatId }],
    update: [{ id: chatId, title: "Owned chat", updatedAt }],
  };
}

beforeEach(() => {
  fakeServer.reset({ select: [], update: [] });
});

describe("chat server actions return { ok: false, error: 'not_found' } instead of throwing 'Chat not found.' (OTTERCHAT-Z, OTTERCHAT-12, OTTERCHAT-10)", () => {
  for (const [actionName, callAction] of Object.entries(notFoundActionCalls)) {
    for (const [label, chatId] of unownedChats) {
      it(`${actionName} resolves a not_found result for a chat ${label}, without writing chat events`, async () => {
        const result = await callAction(chatId);

        assert.deepEqual(result, NOT_FOUND);
        assert.equal(fakeServer.operations.includes("insert"), false);
        assert.equal(fakeServer.operations.includes("delete"), false);
      });
    }
  }

  it("skipChatAuthorizationAction resolves a not_found result when the chat is deleted after the ownership check", async () => {
    fakeServer.reset({ select: [{ eventIndex: 0, id: "chat_1" }], update: [] });

    const result = await actions.skipChatAuthorizationAction({
      chatId: "chat_1",
      events: [event],
      session,
    });

    assert.deepEqual(result, NOT_FOUND);
  });
});

describe("chat server actions keep their success results for chats the viewer owns", () => {
  it("saveChatSnapshotAction and appendChatEventAction resolve { ok: true }", async () => {
    fakeServer.reset(ownedChatRows("chat_1"));

    assert.deepEqual(
      await actions.saveChatSnapshotAction({ chatId: "chat_1", events: [event], session }),
      { ok: true },
    );
    assert.deepEqual(
      await actions.appendChatEventAction({ chatId: "chat_1", event, eventIndex: 0 }),
      { ok: true },
    );
  });

  it("markChatPendingMessageAction resolves the updated chat row", async () => {
    fakeServer.reset(ownedChatRows("chat_1"));

    assert.deepEqual(
      await actions.markChatPendingMessageAction({ chatId: "chat_1", message: "hello" }),
      { id: "chat_1", title: "Owned chat", updatedAt: "2026-12-16T20:00:00.000Z" },
    );
  });

  it("skipChatAuthorizationAction resolves the chat, event index and event count", async () => {
    fakeServer.reset(ownedChatRows("chat_1"));

    assert.deepEqual(
      await actions.skipChatAuthorizationAction({ chatId: "chat_1", events: [event], session }),
      {
        chat: { id: "chat_1", title: "Owned chat", updatedAt: "2026-12-16T20:00:00.000Z" },
        eventCount: 1,
        eventIndex: 3,
      },
    );
  });
});

describe("persistence-client (database mode) turns a not_found action result into its existing 'Chat not found.' rejection", () => {
  const clientCalls = {
    appendClientChatEvent: () =>
      client.appendClientChatEvent("database", { chatId: "chat_x", event, eventIndex: 0 }),
    markClientChatPendingMessage: () =>
      client.markClientChatPendingMessage("database", { chatId: "chat_x", message: "hello" }),
    saveClientChatSnapshot: () =>
      client.saveClientChatSnapshot("database", { chatId: "chat_x", events: [event], session }),
    skipClientChatAuthorization: () =>
      client.skipClientChatAuthorization("database", {
        chatId: "chat_x",
        events: [event],
        session,
      }),
  };

  for (const [name, call] of Object.entries(clientCalls)) {
    it(`${name} rejects with "Chat not found." so the chat UI's catch shows the error`, async () => {
      await assert.rejects(call(), { message: "Chat not found." });
    });
  }

  it("passes owned-chat results through unchanged", async () => {
    fakeServer.reset(ownedChatRows("chat_1"));

    assert.deepEqual(
      await client.markClientChatPendingMessage("database", { chatId: "chat_1", message: "hi" }),
      { id: "chat_1", title: "Owned chat", updatedAt: "2026-12-16T20:00:00.000Z" },
    );
    assert.equal(
      (await client.skipClientChatAuthorization("database", {
        chatId: "chat_1",
        events: [event],
        session,
      })).eventIndex,
      3,
    );
    await assert.doesNotReject(
      client.saveClientChatSnapshot("database", { chatId: "chat_1", events: [event], session }),
    );
    await assert.doesNotReject(
      client.appendClientChatEvent("database", { chatId: "chat_1", event, eventIndex: 0 }),
    );
  });
});
