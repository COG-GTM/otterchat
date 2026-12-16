import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import { parseClaimAnonChatInput } from "../lib/chat/claim-anon-input.ts";

const validSession = { id: "session-1" };
const validEvents = [{ type: "message" }, { type: "done" }];

function payload(overrides: Record<string, unknown> = {}) {
  return { events: validEvents, session: validSession, title: "Hello", ...overrides };
}

describe("parseClaimAnonChatInput rejects malformed claimAnonChatAction payloads (OTTERCHAT-1N/1M/1K)", () => {
  it("rejects non-array events (object) instead of crashing with `events.map is not a function`", () => {
    assert.throws(
      () => parseClaimAnonChatInput(payload({ events: { 0: { type: "message" }, length: 1 } })),
      { message: /events must be an array/ },
    );
  });

  it("rejects non-array events (string) instead of crashing with `events.map is not a function`", () => {
    assert.throws(() => parseClaimAnonChatInput(payload({ events: "[]" })), {
      message: /events must be an array/,
    });
  });

  it("rejects null or missing events instead of crashing reading `length`", () => {
    assert.throws(() => parseClaimAnonChatInput(payload({ events: null })), {
      message: /events must be an array/,
    });
    assert.throws(() => parseClaimAnonChatInput(payload({ events: undefined })), {
      message: /events must be an array/,
    });
  });

  it("rejects null or non-string title instead of crashing in createFallbackTitle `.replace`", () => {
    for (const title of [null, undefined, 42, {}, ["Hello"]]) {
      assert.throws(() => parseClaimAnonChatInput(payload({ title })), {
        message: /title must be a string/,
      });
    }
  });

  it("rejects missing, null, or non-object session", () => {
    for (const session of [undefined, null, "session-1", 1, []]) {
      assert.throws(() => parseClaimAnonChatInput(payload({ session })), {
        message: /session must be an object/,
      });
    }
  });

  it("rejects a payload that is not an object at all", () => {
    for (const input of [undefined, null, "payload", 1, []]) {
      assert.throws(() => parseClaimAnonChatInput(input), { message: /Invalid chat to claim/ });
    }
  });
});

describe("parseClaimAnonChatInput accepts valid claimAnonChatAction payloads unchanged", () => {
  it("returns the same events, session and title for a valid payload", () => {
    const input = payload();
    const parsed = parseClaimAnonChatInput(input);
    assert.equal(parsed.events, input.events);
    assert.equal(parsed.session, input.session);
    assert.equal(parsed.title, "Hello");
  });

  it("accepts an empty events array and an empty title", () => {
    const parsed = parseClaimAnonChatInput(payload({ events: [], title: "" }));
    assert.deepEqual(parsed.events, []);
    assert.equal(parsed.title, "");
  });
});

describe("claimAnonChatAction validates its input before touching it", () => {
  it("calls parseClaimAnonChatInput before reading events.length or calling importChat", () => {
    const source = readFileSync(new URL("../app/actions/anon.ts", import.meta.url), "utf8");
    const action = source.slice(source.indexOf("export async function claimAnonChatAction"));
    const parseAt = action.indexOf("parseClaimAnonChatInput(input)");
    assert.notEqual(parseAt, -1, "claimAnonChatAction must call parseClaimAnonChatInput(input)");
    assert.doesNotMatch(action, /input\.(events|session|title)/, "must not read raw input fields");
    assert.ok(parseAt < action.indexOf("importChat("), "must validate before importChat");
  });
});
