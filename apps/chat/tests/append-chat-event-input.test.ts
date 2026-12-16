import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import { parseAppendChatEventInput } from "../lib/chat/append-event-input.ts";

const validEvent = { type: "text-delta", delta: "hi" };
const validInput = { chatId: "chat_123", event: validEvent, eventIndex: 0 };

describe("parseAppendChatEventInput (OTTERCHAT-1G)", () => {
  it("accepts a well-formed event payload unchanged", () => {
    assert.deepEqual(parseAppendChatEventInput(validInput), validInput);
    assert.deepEqual(parseAppendChatEventInput({ ...validInput, eventIndex: 42 }), {
      ...validInput,
      eventIndex: 42,
    });
    assert.equal(
      parseAppendChatEventInput({ ...validInput, eventIndex: 2 ** 31 - 1 }).eventIndex,
      2 ** 31 - 1,
    );
  });

  it("rejects event: undefined instead of letting drizzle throw 'No values to set'", () => {
    assert.throws(
      () => parseAppendChatEventInput({ ...validInput, event: undefined }),
      /Invalid chat event/,
    );
    const { event: _omitted, ...withoutEvent } = validInput;
    assert.throws(() => parseAppendChatEventInput(withoutEvent), /Invalid chat event/);
  });

  it("rejects non-object events (null, arrays, primitives)", () => {
    for (const event of [null, [], "event", 1, true]) {
      assert.throws(
        () => parseAppendChatEventInput({ ...validInput, event }),
        /Invalid chat event/,
        `event=${JSON.stringify(event)} should be rejected`,
      );
    }
  });

  it("rejects eventIndex values that don't fit the Postgres integer column (NaN, Infinity, fractions, negatives, > 2^31-1)", () => {
    for (const eventIndex of [NaN, Infinity, -Infinity, 1.5, -1, 2 ** 31, 2 ** 53, "0", undefined, null]) {
      assert.throws(
        () => parseAppendChatEventInput({ ...validInput, eventIndex }),
        /Invalid chat event/,
        `eventIndex=${String(eventIndex)} should be rejected`,
      );
    }
  });

  it("rejects missing or empty chatId", () => {
    for (const chatId of ["", undefined, null, 123]) {
      assert.throws(
        () => parseAppendChatEventInput({ ...validInput, chatId }),
        /Invalid chat event/,
        `chatId=${String(chatId)} should be rejected`,
      );
    }
  });

  it("rejects null or non-object input instead of crashing on input.chatId", () => {
    for (const input of [null, undefined, "chat_123", 0, []]) {
      assert.throws(() => parseAppendChatEventInput(input), /Invalid chat event/);
    }
  });
});

describe("appendChatEventAction validates input before writing to the database", () => {
  it("parses input with parseAppendChatEventInput and passes only parsed values to appendChatEvent", () => {
    const source = readFileSync(new URL("../app/actions/chat.ts", import.meta.url), "utf8");
    const action = source.match(
      /export async function appendChatEventAction\([\s\S]*?\n\}\n/,
    )?.[0];

    assert.ok(action, "appendChatEventAction must exist in app/actions/chat.ts");

    const parseAt = action.indexOf("parseAppendChatEventInput(input)");
    const writeAt = action.indexOf("appendChatEvent(");

    assert.ok(parseAt !== -1, "appendChatEventAction must call parseAppendChatEventInput(input)");
    assert.ok(parseAt < writeAt, "input must be validated before appendChatEvent runs");
    assert.doesNotMatch(
      action,
      /input\.(chatId|event|eventIndex)/,
      "appendChatEvent must receive the parsed values, not raw client input",
    );
    assert.match(
      action,
      /appendChatEvent\(\{\s*chatId,\s*event,\s*eventIndex,\s*userId: viewer\.id,?\s*\}\)/,
      "appendChatEvent must be called with the parsed chatId, event and eventIndex",
    );
  });
});
