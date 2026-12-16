import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import {
  NO_AUTHORIZATION_EVENTS_ERROR,
  validateSkipAuthorizationEvents,
} from "../lib/chat/authorization-events.ts";

describe("validateSkipAuthorizationEvents (OTTERCHAT-29)", () => {
  it("rejects an empty events array as a validation result instead of throwing", () => {
    assert.deepEqual(validateSkipAuthorizationEvents([]), {
      ok: false,
      error: NO_AUTHORIZATION_EVENTS_ERROR,
    });
  });

  it("rejects missing or non-array events without throwing", () => {
    for (const events of [undefined, null, "events", 42, {}, { length: 2 }]) {
      assert.deepEqual(validateSkipAuthorizationEvents(events), {
        ok: false,
        error: NO_AUTHORIZATION_EVENTS_ERROR,
      });
    }
  });

  it("accepts the two declined-authorization events the UI sends", () => {
    const events = [
      { type: "authorization-declined", data: {} },
      { type: "message", data: {} },
    ];
    const result = validateSkipAuthorizationEvents(events);

    assert.equal(result.ok, true);
    assert.equal(result.ok && result.events, events);
  });
});

describe("skipChatAuthorizationAction validates events before touching the DB", () => {
  const source = readFileSync(new URL("../app/actions/chat.ts", import.meta.url), "utf8");
  const actionStart = source.indexOf("export async function skipChatAuthorizationAction");
  const actionBody = source.slice(
    actionStart,
    source.indexOf("\nexport async function", actionStart + 1),
  );

  it("returns the validation failure before calling skipChatAuthorization", () => {
    assert.notEqual(actionStart, -1);
    const validateAt = actionBody.indexOf("validateSkipAuthorizationEvents(input.events)");
    const returnAt = actionBody.search(/if\s*\(\s*!validation\.ok\s*\)\s*\{\s*return validation;/);
    const queryAt = actionBody.indexOf("skipChatAuthorization(");

    assert.notEqual(validateAt, -1, "action must validate input.events");
    assert.notEqual(returnAt, -1, "action must return the validation failure");
    assert.ok(queryAt > returnAt, "validation must short-circuit before skipChatAuthorization");
    assert.match(actionBody, /events:\s*validation\.events/);
  });
});

describe("skipClientChatAuthorization surfaces the validation failure to the UI", () => {
  const source = readFileSync(new URL("../lib/chat/persistence-client.ts", import.meta.url), "utf8");
  const fnStart = source.indexOf("export async function skipClientChatAuthorization");
  const fnBody = source.slice(fnStart, source.indexOf("\nexport ", fnStart + 1));

  it("throws result.error when the server action returns ok: false, so agent-chat rolls back and calls setClientError", () => {
    assert.notEqual(fnStart, -1);
    assert.match(
      fnBody,
      /await skipChatAuthorizationAction\(input\);\s*if\s*\(\s*!result\.ok\s*\)\s*\{\s*throw new Error\(result\.error\);/,
    );
  });
});
