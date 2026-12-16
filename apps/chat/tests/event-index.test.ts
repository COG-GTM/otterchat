import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { assertChatEventIndex } from "../lib/chat/event-index.ts";

const INVALID_EVENT_INDEX = /Event index must be a non-negative integer\./;

describe("assertChatEventIndex", () => {
  it("rejects an omitted eventIndex (OTTERCHAT-1H: Postgres not-null violation on event_index)", () => {
    assert.throws(() => assertChatEventIndex(undefined), INVALID_EVENT_INDEX);
  });

  it("rejects NaN (OTTERCHAT-1H: Postgres invalid input syntax for type integer)", () => {
    assert.throws(() => assertChatEventIndex(Number.NaN), INVALID_EVENT_INDEX);
  });

  it("rejects null", () => {
    assert.throws(() => assertChatEventIndex(null), INVALID_EVENT_INDEX);
  });

  it("rejects negative integers", () => {
    assert.throws(() => assertChatEventIndex(-1), INVALID_EVENT_INDEX);
  });

  it("rejects fractional numbers", () => {
    assert.throws(() => assertChatEventIndex(1.5), INVALID_EVENT_INDEX);
  });

  it("rejects Infinity", () => {
    assert.throws(() => assertChatEventIndex(Number.POSITIVE_INFINITY), INVALID_EVENT_INDEX);
    assert.throws(() => assertChatEventIndex(Number.NEGATIVE_INFINITY), INVALID_EVENT_INDEX);
  });

  it("rejects numeric strings", () => {
    assert.throws(() => assertChatEventIndex("3"), INVALID_EVENT_INDEX);
  });

  it("accepts 0 and positive integers", () => {
    assert.doesNotThrow(() => assertChatEventIndex(0));
    assert.doesNotThrow(() => assertChatEventIndex(1));
    assert.doesNotThrow(() => assertChatEventIndex(42));
  });
});
