import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import * as limits from "../lib/chat/limits.ts";

const INVALID_MESSAGE = "Message must be text.";
const TOO_LONG_MESSAGE = `Messages must be ${limits.MAX_CHAT_MESSAGE_CHARS.toLocaleString()} characters or fewer.`;

// Payloads observed in Sentry OTTERCHAT-1T / OTTERCHAT-1B: server actions are
// public POST endpoints, so the TypeScript `string` type is not enforced.
const nonStringMessages = [
  ["undefined", undefined],
  ["null", null],
  ["a number", 42],
  ["an object", { text: "hi" }],
] as const;

function assertValidationError(fn: () => unknown, message: string) {
  assert.throws(fn, (error: unknown) => {
    assert.ok(error instanceof Error, "expected an Error");
    assert.ok(!(error instanceof TypeError), `expected a validation Error, got TypeError: ${error.message}`);
    assert.equal(error.message, message);
    return true;
  });
}

describe("assertValidChatMessage (markChatPendingMessageAction `message`)", () => {
  for (const [label, value] of nonStringMessages) {
    it(`rejects ${label} with a validation error instead of a .trim() TypeError`, () => {
      assertValidationError(() => limits.assertValidChatMessage(value), INVALID_MESSAGE);
    });
  }

  it("accepts a normal string message", () => {
    assert.doesNotThrow(() => limits.assertValidChatMessage("hello otter"));
  });

  it("accepts a message of exactly 8000 characters", () => {
    assert.doesNotThrow(() => limits.assertValidChatMessage("a".repeat(8000)));
  });

  it("still rejects a string over 8000 characters with the length error", () => {
    assertValidationError(() => limits.assertValidChatMessage("a".repeat(8001)), TOO_LONG_MESSAGE);
  });
});

describe("assertValidOptionalChatMessage (createChatAction `pendingUserMessage`)", () => {
  it("allows a missing (undefined) pendingUserMessage since it is optional", () => {
    assert.doesNotThrow(() => limits.assertValidOptionalChatMessage(undefined));
  });

  it("allows an empty string pendingUserMessage", () => {
    assert.doesNotThrow(() => limits.assertValidOptionalChatMessage(""));
  });

  it("accepts a normal string pendingUserMessage", () => {
    assert.doesNotThrow(() => limits.assertValidOptionalChatMessage("draw an otter"));
  });

  for (const [label, value] of nonStringMessages.filter(([, v]) => v !== undefined)) {
    it(`rejects a present ${label} pendingUserMessage with a validation error`, () => {
      assertValidationError(() => limits.assertValidOptionalChatMessage(value), INVALID_MESSAGE);
    });
  }

  it("still rejects a pendingUserMessage over 8000 characters with the length error", () => {
    assertValidationError(
      () => limits.assertValidOptionalChatMessage("a".repeat(8001)),
      TOO_LONG_MESSAGE,
    );
  });
});

describe("chat server actions validate message input before use", () => {
  const source = readFileSync(new URL("../app/actions/chat.ts", import.meta.url), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, "");

  function actionBody(name: string) {
    const start = source.indexOf(`export async function ${name}(`);
    assert.notEqual(start, -1, `${name} must exist in app/actions/chat.ts`);
    const next = source.indexOf("export async function ", start + 1);
    return source.slice(start, next === -1 ? undefined : next);
  }

  function assertGuardBeforePersistence(name: string, guard: RegExp, persistenceCall: string) {
    const body = actionBody(name);
    const guardIndex = body.search(guard);
    const persistenceIndex = body.indexOf(persistenceCall);
    assert.notEqual(guardIndex, -1, `${name} must contain ${guard}`);
    assert.notEqual(persistenceIndex, -1, `${name} must call ${persistenceCall}`);
    assert.ok(guardIndex < persistenceIndex, `${name} must run ${guard} before ${persistenceCall}`);
  }

  it("createChatAction validates pendingUserMessage with assertValidOptionalChatMessage before createChat", () => {
    assertGuardBeforePersistence(
      "createChatAction",
      /assertValidOptionalChatMessage\(\s*input\?\.pendingUserMessage\s*\)/,
      "createChat(",
    );
  });

  it("markChatPendingMessageAction validates message with assertValidChatMessage before markChatPendingMessage", () => {
    assertGuardBeforePersistence(
      "markChatPendingMessageAction",
      /assertValidChatMessage\(\s*input\.message\s*\)/,
      "markChatPendingMessage(",
    );
  });

  it("markChatPendingMessageAction rejects a non-string chatId before markChatPendingMessage", () => {
    assertGuardBeforePersistence(
      "markChatPendingMessageAction",
      /typeof input\?\.chatId !== "string"\)\s*\{\s*throw new Error\(/,
      "markChatPendingMessage(",
    );
  });

  it("server actions no longer call assertChatMessageLength on unvalidated input", () => {
    assert.doesNotMatch(source, /assertChatMessageLength\(/);
  });
});
