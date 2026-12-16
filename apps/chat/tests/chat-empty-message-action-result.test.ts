import assert from "node:assert/strict";
import { register } from "node:module";
import { beforeEach, describe, it } from "node:test";

import { fakeServer } from "./support/fake-server-deps.ts";

register("./support/app-module-hooks.ts", import.meta.url);

const actions = await import("../app/actions/chat.ts");
const client = await import("../lib/chat/persistence-client.ts");

const EMPTY_MESSAGE_RESULT = { error: "Message cannot be empty.", ok: false };

const emptyMessages = [
  ["an empty string", ""],
  ["a whitespace-only string", "   \n\t"],
] as const;

beforeEach(() => {
  fakeServer.reset({
    update: [{ id: "chat_1", title: "Owned chat", updatedAt: new Date("2026-12-16T20:00:00.000Z") }],
  });
});

describe("markChatPendingMessageAction rejects empty messages as a validation result instead of throwing a 500 (OTTERCHAT-1V)", () => {
  for (const [label, message] of emptyMessages) {
    it(`resolves { ok: false, error: "Message cannot be empty." } for ${label} without writing to the database`, async () => {
      const result = await actions.markChatPendingMessageAction({ chatId: "chat_1", message });

      assert.deepEqual(result, EMPTY_MESSAGE_RESULT);
      assert.deepEqual(fakeServer.operations, []);
    });

    it(`markClientChatPendingMessage still rejects ${label} with the "Message cannot be empty." error shown in the composer`, async () => {
      await assert.rejects(
        client.markClientChatPendingMessage("database", { chatId: "chat_1", message }),
        { message: "Message cannot be empty." },
      );
      assert.deepEqual(fakeServer.operations, []);
    });
  }

  it("still saves a non-empty message as the trimmed pending message", async () => {
    const result = await actions.markChatPendingMessageAction({
      chatId: "chat_1",
      message: "  hello  ",
    });

    assert.deepEqual(result, {
      id: "chat_1",
      title: "Owned chat",
      updatedAt: "2026-12-16T20:00:00.000Z",
    });
    assert.deepEqual(fakeServer.operations, ["update"]);
  });
});
