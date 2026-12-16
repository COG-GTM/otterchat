import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import type { ErrorEvent } from "@sentry/nextjs";

import {
  CHAT_NOT_FOUND_ERROR_NAME,
  ChatNotFoundError,
  dropExpectedChatErrors,
} from "../lib/chat/errors.ts";

function errorEvent(type: string, value: string): ErrorEvent {
  return {
    type: undefined,
    exception: { values: [{ type, value }] },
  };
}

describe("ChatNotFoundError", () => {
  it("keeps the user-facing message and a distinct name for Sentry grouping", () => {
    const error = new ChatNotFoundError();
    assert.ok(error instanceof Error);
    assert.equal(error.message, "Chat not found.");
    assert.equal(error.name, CHAT_NOT_FOUND_ERROR_NAME);
  });
});

describe("dropExpectedChatErrors", () => {
  it("drops the event when a server action throws ChatNotFoundError (OTTERCHAT-Z)", () => {
    // Serialized type differs so only the originalException check can match.
    const event = errorEvent("Error", "Chat not found.");
    assert.equal(
      dropExpectedChatErrors(event, { originalException: new ChatNotFoundError() }),
      null,
    );
  });

  it("drops the event by exception type when the original exception is unavailable", () => {
    const event = errorEvent(CHAT_NOT_FOUND_ERROR_NAME, "Chat not found.");
    assert.equal(dropExpectedChatErrors(event, {}), null);
  });

  it("still reports unrelated errors, including generic Errors with the same message", () => {
    const generic = errorEvent("Error", "Chat not found.");
    assert.equal(
      dropExpectedChatErrors(generic, { originalException: new Error("Chat not found.") }),
      generic,
    );

    const typeError = errorEvent("TypeError", "Cannot read properties of undefined");
    assert.equal(dropExpectedChatErrors(typeError, {}), typeError);
  });

  it("reports each dropped event with its transaction and request path", () => {
    const event: ErrorEvent = {
      exception: {
        values: [
          {
            type: CHAT_NOT_FOUND_ERROR_NAME,
            value: "Chat not found.",
            stacktrace: {
              frames: [{ function: "markChatPendingMessageAction" }, { function: "markChatPendingMessage" }],
            },
          },
        ],
      },
      type: undefined,
      transaction: "POST /chat/[id]",
      contexts: { nextjs: { request_path: "/chat/7281464c-37cb-42df-8325-bd35c528d964?ref=abc" } },
    };
    const reported: unknown[] = [];
    assert.equal(dropExpectedChatErrors(event, {}, (attributes) => reported.push(attributes)), null);
    assert.deepEqual(reported, [
      {
        transaction: "POST /chat/[id]",
        requestPath: "/chat/7281464c-37cb-42df-8325-bd35c528d964",
        operation: "markChatPendingMessage",
      },
    ]);
  });

  it("does not report events it keeps", () => {
    const event = errorEvent("TypeError", "boom");
    let calls = 0;
    dropExpectedChatErrors(event, {}, () => calls++);
    assert.equal(calls, 0);
  });

  it("still reports events without exception data", () => {
    const message: ErrorEvent = { type: undefined, message: "something broke" };
    assert.equal(dropExpectedChatErrors(message, {}), message);
  });
});

describe("chat ownership checks throw ChatNotFoundError", () => {
  const queries = readFileSync(new URL("../lib/db/queries.ts", import.meta.url), "utf8");

  it("lib/db/queries.ts no longer throws a generic Error for missing chats", () => {
    assert.doesNotMatch(queries, /new Error\(\s*["']Chat not found\.["']\s*\)/);
    assert.match(queries, /throw new ChatNotFoundError\(\)/);
  });

  for (const file of ["sentry.server.config.ts", "sentry.edge.config.ts"]) {
    it(`${file} filters expected chat errors in beforeSend and logs each drop`, () => {
      const source = readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
      assert.match(source, /beforeSend:\s*\(event, hint\)\s*=>\s*dropExpectedChatErrors\(event, hint,/);
      assert.match(source, /Sentry\.logger\.warn\(\s*"Chat not found"/);
      assert.match(source, /Sentry\.flush\(/);
    });
  }
});
