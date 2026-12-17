import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { replaceNulCharacters } from "../lib/db/replace-nul-characters.ts";

const NUL = String.fromCharCode(0);

describe("replaceNulCharacters", () => {
  it("removes NUL from the chat snapshot events that failed the chat_event insert (OTTERCHAT-2G)", () => {
    const events = [
      { type: "message.received", data: { turnId: "turn1", message: "controlled url probe prompt" } },
      { type: "step.started", data: { turnId: "turn1", stepIndex: 0 } },
      {
        type: "message.completed",
        data: { turnId: "turn1", stepIndex: 0, message: `[x](<jav${NUL}ascript:x>)`, finishReason: "stop" },
      },
      { type: "turn.completed", data: { turnId: "turn1" } },
    ];

    const stored = replaceNulCharacters(events);

    assert.equal(JSON.stringify(stored).includes("\\u0000"), false);
    assert.equal(stored[2]?.data.message, "[x](<jav\uFFFDascript:x>)");
    assert.deepEqual(stored[0], events[0]);
    assert.deepEqual(stored[3], events[3]);
  });

  it("removes NUL from nested authorization URLs (OTTERCHAT-1H)", () => {
    const event = {
      type: "authorization.required",
      data: { authorization: { url: `java${NUL}script:void(0)`, scopes: [`a${NUL}`, "b"] } },
    };

    assert.deepEqual(replaceNulCharacters(event), {
      type: "authorization.required",
      data: { authorization: { url: "java\uFFFDscript:void(0)", scopes: ["a\uFFFD", "b"] } },
    });
  });

  it("never strips NUL in a way that turns a payload into a javascript: URL", () => {
    const value = replaceNulCharacters(`jav${NUL}${NUL}ascript:alert(1)`);

    assert.equal(value, "jav\uFFFD\uFFFDascript:alert(1)");
    assert.equal(value.toLowerCase().includes("javascript:"), false);
  });

  it("replaces NUL in object keys", () => {
    assert.deepEqual(replaceNulCharacters({ [`k${NUL}`]: 1 }), { "k\uFFFD": 1 });
  });

  it("leaves values without NUL unchanged", () => {
    const session = { id: "s1", steps: [1, true, null, { text: "hello" }], nested: { empty: "" } };

    assert.deepEqual(replaceNulCharacters(session), session);
    assert.equal(replaceNulCharacters("plain"), "plain");
    assert.equal(replaceNulCharacters(42), 42);
    assert.equal(replaceNulCharacters(null), null);
    assert.equal(replaceNulCharacters(undefined), undefined);
  });

  it("does not rebuild non-plain objects", () => {
    const date = new Date("2026-12-17T16:55:02.211Z");

    assert.equal(replaceNulCharacters({ at: date }).at, date);
  });
});
