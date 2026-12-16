import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import type { ErrorEvent } from "@sentry/nextjs";

import { ChatNotFoundError, dropExpectedErrors } from "../lib/chat/errors.ts";

const event = { type: undefined, event_id: "abc" } as ErrorEvent;

describe("ChatNotFoundError", () => {
  it("keeps the user-facing 'Chat not found.' message", () => {
    const error = new ChatNotFoundError();
    assert.ok(error instanceof Error);
    assert.equal(error.message, "Chat not found.");
    assert.equal(error.name, "ChatNotFoundError");
  });
});

describe("dropExpectedErrors", () => {
  it("drops a ChatNotFoundError from a server action on a chat the viewer does not own (OTTERCHAT-12)", () => {
    assert.equal(dropExpectedErrors(event, { originalException: new ChatNotFoundError() }), null);
  });

  it("drops a ChatNotFoundError whose class identity was lost across bundles", () => {
    const error = new Error("Chat not found.");
    error.name = "ChatNotFoundError";
    assert.equal(dropExpectedErrors(event, { originalException: error }), null);
  });

  it("still reports a plain Error that happens to say 'Chat not found.'", () => {
    assert.equal(dropExpectedErrors(event, { originalException: new Error("Chat not found.") }), event);
  });

  it("still reports unrelated errors and events without an original exception", () => {
    assert.equal(dropExpectedErrors(event, { originalException: new TypeError("boom") }), event);
    assert.equal(dropExpectedErrors(event, { originalException: "Chat not found." }), event);
    assert.equal(dropExpectedErrors(event, {}), event);
  });
});

describe("chat ownership guards", () => {
  it("lib/db/queries.ts throws ChatNotFoundError, never a plain 'Chat not found.' Error", () => {
    const source = readFileSync(new URL("../lib/db/queries.ts", import.meta.url), "utf8");
    assert.doesNotMatch(source, /new Error\(\s*["']Chat not found\.["']\s*\)/);
    assert.match(source, /throw new ChatNotFoundError\(\)/);
  });

  for (const file of ["sentry.server.config.ts", "sentry.edge.config.ts"]) {
    it(`${file} filters expected errors with beforeSend: dropExpectedErrors`, () => {
      const source = readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
      assert.match(source, /beforeSend:\s*dropExpectedErrors/);
    });
  }
});
