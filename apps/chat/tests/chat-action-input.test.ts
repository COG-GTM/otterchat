import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import {
  ChatActionInputError,
  parseAppendChatEventInput,
  parseChatSessionStateInput,
  parseChatSnapshotInput,
} from "../lib/chat/action-input.ts";

const session = { sessionId: "s_1", continuationToken: "tok", streamIndex: 3 };
const event = { type: "text-delta", delta: "hello", index: 0 };

function sentryCyclicPayload() {
  // OTTERCHAT-27: `{ self: [<itself>] }` decoded by React's server-action reply parser.
  const value: { self: unknown[] } = { self: [] };
  value.self.push(value);
  return value;
}

describe("chat server action input rejects cyclic payloads before jsonb writes (OTTERCHAT-27)", () => {
  it("rejects an event shaped like the Sentry payload ({ self: [itself] })", () => {
    assert.throws(
      () => parseAppendChatEventInput({ chatId: "c1", event: sentryCyclicPayload(), eventIndex: 0 }),
      ChatActionInputError,
    );
  });

  it("rejects a session shaped like the Sentry payload ({ self: [itself] })", () => {
    assert.throws(
      () => parseChatSessionStateInput({ chatId: "c1", session: sentryCyclicPayload() }),
      ChatActionInputError,
    );
  });

  it("rejects an events array that contains itself", () => {
    const events: unknown[] = [event];
    events.push(events);
    assert.throws(() => parseChatSnapshotInput({ chatId: "c1", events, session }), ChatActionInputError);
  });

  it("rejects a nested cycle inside one of the events[] entries", () => {
    const inner: Record<string, unknown> = { kind: "tool" };
    const nested = { type: "tool-call", payload: { args: { inner } } };
    inner.back = nested;
    assert.throws(
      () => parseChatSnapshotInput({ chatId: "c1", events: [event, nested], session }),
      ChatActionInputError,
    );
  });

  it("rejects non-array events, non-integer or negative eventIndex, and missing chatId", () => {
    assert.throws(() => parseChatSnapshotInput({ chatId: "c1", events: null, session }), ChatActionInputError);
    assert.throws(() => parseChatSnapshotInput({ chatId: "c1", events: { 0: event }, session }), ChatActionInputError);
    assert.throws(() => parseAppendChatEventInput({ chatId: "c1", event, eventIndex: -1 }), ChatActionInputError);
    assert.throws(() => parseAppendChatEventInput({ chatId: "c1", event, eventIndex: 1.5 }), ChatActionInputError);
    assert.throws(() => parseChatSessionStateInput({ session }), ChatActionInputError);
    assert.throws(() => parseChatSessionStateInput(null), ChatActionInputError);
  });

  it("accepts a normal event, events snapshot and session state unchanged", () => {
    assert.deepEqual(parseAppendChatEventInput({ chatId: "c1", event, eventIndex: 0 }), {
      chatId: "c1",
      event,
      eventIndex: 0,
    });
    const snapshot = parseChatSnapshotInput({ chatId: "c1", events: [event, { ...event, index: 1 }], session });
    assert.deepEqual(snapshot.events, [event, { ...event, index: 1 }]);
    assert.deepEqual(snapshot.session, session);
    assert.deepEqual(parseChatSessionStateInput({ chatId: "c1", session }).session, session);
  });

  it("accepts a shared-but-acyclic reference reused across events and fields", () => {
    const shared = { text: "same object referenced twice" };
    const events = [
      { type: "message", a: shared, b: shared },
      { type: "message", c: [shared, shared] },
    ];
    const parsed = parseChatSnapshotInput({ chatId: "c1", events, session });
    assert.equal(parsed.events.length, 2);
    assert.doesNotThrow(() => JSON.stringify(parsed.events));
  });

  it("validates a deeply shared-reference DAG in linear time instead of re-walking every path", { timeout: 2000 }, () => {
    let node: Record<string, unknown> = { leaf: true };
    for (let i = 0; i < 60; i++) {
      node = { left: node, right: node };
    }
    const started = performance.now();
    parseAppendChatEventInput({ chatId: "c1", event: node, eventIndex: 0 });
    assert.ok(performance.now() - started < 500);
  });
});

describe("app/actions/chat.ts validates input before touching the database", () => {
  const source = readFileSync(new URL("../app/actions/chat.ts", import.meta.url), "utf8");
  const actions = [
    ["saveChatSnapshotAction", "parseChatSnapshotInput"],
    ["skipChatAuthorizationAction", "parseChatSnapshotInput"],
    ["appendChatEventAction", "parseAppendChatEventInput"],
    ["saveChatSessionStateAction", "parseChatSessionStateInput"],
  ] as const;

  for (const [action, parser] of actions) {
    it(`${action} calls ${parser}(input) before requireViewer() and the DB write`, () => {
      const start = source.indexOf(`export async function ${action}(`);
      assert.notEqual(start, -1, `${action} not found`);
      const end = source.indexOf("\nexport ", start + 1);
      const body = source.slice(start, end === -1 ? undefined : end);
      const parseAt = body.indexOf(`${parser}(input)`);
      assert.notEqual(parseAt, -1, `${action} must call ${parser}(input)`);
      assert.ok(parseAt < body.indexOf("requireViewer()"), `${action} must validate before requireViewer()`);
      assert.doesNotMatch(body, /\binput\.(chatId|event|events|session|eventIndex)\b/, `${action} must only pass validated fields`);
    });
  }
});
