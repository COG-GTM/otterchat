import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  INVALID_REQUEST_MESSAGE,
  parseCreateChatInput,
  parsePendingMessageInput,
} from "../lib/chat/action-input.ts";

// Mirrors React Flight's createTemporaryReference: a function whose property
// getters throw "Cannot access <prop> on the server" (OTTERCHAT-28).
function createTemporaryClientReference() {
  return new Proxy(function () {}, {
    get(_target, prop) {
      throw new Error(
        `Cannot access ${String(prop)} on the server. You cannot dot into a temporary client reference from a server component. You can only pass the value through to the client.`,
      );
    },
  });
}

const invalidRequest = { message: INVALID_REQUEST_MESSAGE };

describe("parseCreateChatInput", () => {
  it("accepts a string pendingUserMessage or no input", () => {
    assert.deepEqual(parseCreateChatInput({ pendingUserMessage: "hi" }), {
      pendingUserMessage: "hi",
    });
    assert.deepEqual(parseCreateChatInput({}), {});
    assert.equal(parseCreateChatInput(undefined), undefined);
  });

  it("rejects a temporary client reference pendingUserMessage without touching it (OTTERCHAT-28)", () => {
    assert.throws(
      () => parseCreateChatInput({ pendingUserMessage: createTemporaryClientReference() }),
      invalidRequest,
    );
  });

  it("rejects a temporary client reference as the whole input", () => {
    assert.throws(() => parseCreateChatInput(createTemporaryClientReference()), invalidRequest);
  });

  it("rejects non-string pendingUserMessage values (OTTERCHAT-1B, OTTERCHAT-1D)", () => {
    for (const pendingUserMessage of [42, true, null, ["hi"], { text: "hi" }]) {
      assert.throws(() => parseCreateChatInput({ pendingUserMessage }), invalidRequest);
    }
  });
});

describe("parsePendingMessageInput", () => {
  it("accepts a chatId and string message", () => {
    assert.deepEqual(parsePendingMessageInput({ chatId: "c1", message: "hi" }), {
      chatId: "c1",
      message: "hi",
    });
  });

  it("rejects temporary client references and non-string messages", () => {
    for (const message of [createTemporaryClientReference(), 42, null, undefined, {}]) {
      assert.throws(() => parsePendingMessageInput({ chatId: "c1", message }), invalidRequest);
    }
    assert.throws(() => parsePendingMessageInput(createTemporaryClientReference()), invalidRequest);
  });

  it("rejects a missing or empty chatId", () => {
    assert.throws(() => parsePendingMessageInput({ message: "hi" }), invalidRequest);
    assert.throws(() => parsePendingMessageInput({ chatId: "", message: "hi" }), invalidRequest);
  });
});
