import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import { stripNulChars } from "../lib/db/sanitize.ts";

describe("stripNulChars", () => {
  it("strips NUL from the eve session state that failed to save in OTTERCHAT-1X", () => {
    const session = { streamIndex: 0, continuationToken: "a\u0000b", sessionId: "wrun_fake_session" };

    assert.deepEqual(stripNulChars(session), {
      streamIndex: 0,
      continuationToken: "ab",
      sessionId: "wrun_fake_session",
    });
    assert.ok(!JSON.stringify(stripNulChars(session)).includes("\\u0000"));
  });

  it("strips NUL from plain strings such as pending user messages", () => {
    assert.equal(stripNulChars("ab\u0000cd"), "abcd");
    assert.equal(stripNulChars("\u0000\u0000"), "");
  });

  it("strips NUL from nested arrays, objects and keys", () => {
    assert.deepEqual(
      stripNulChars({ "k\u0000ey": [{ text: "x\u0000y" }, ["\u0000z"]], meta: { at: "t\u0000" } }),
      { key: [{ text: "xy" }, ["z"]], meta: { at: "t" } },
    );
  });

  it("leaves non-string values and clean input unchanged", () => {
    const date = new Date("2026-12-16T20:37:21.433Z");

    assert.equal(stripNulChars(null), null);
    assert.equal(stripNulChars(undefined), undefined);
    assert.equal(stripNulChars(42), 42);
    assert.equal(stripNulChars(true), true);
    assert.equal(stripNulChars(date), date);
    assert.deepEqual(stripNulChars({ a: "clean", b: [1, "two"] }), { a: "clean", b: [1, "two"] });
  });

  it("does not mutate the input", () => {
    const session = { continuationToken: "a\u0000b" };

    stripNulChars(session);

    assert.equal(session.continuationToken, "a\u0000b");
  });
});

describe("chat queries strip NUL before writing text/jsonb columns", () => {
  const source = readFileSync(new URL("../lib/db/queries.ts", import.meta.url), "utf8");

  it("never writes a raw session to eve_session", () => {
    assert.doesNotMatch(source, /eveSession:\s*session\b/);
    assert.match(source, /eveSession:\s*stripNulChars\(session\)/);
  });

  it("never writes a raw event to chat_event.event", () => {
    assert.doesNotMatch(source, /^ {6,}event,$/m);
    assert.doesNotMatch(source, /set:\s*\{\s*event\s*\}/);
  });

  it("strips NUL from pending user messages before trimming", () => {
    assert.match(source, /stripNulChars\(message\)\.trim\(\)/);
    assert.match(source, /stripNulChars\(pendingUserMessage\)\.trim\(\)/);
  });
});
