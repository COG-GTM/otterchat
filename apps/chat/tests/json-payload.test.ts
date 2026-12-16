import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { assertJsonPayload } from "../lib/chat/json-payload.ts";

describe("assertJsonPayload", () => {
  it("accepts plain JSON events and sessions", () => {
    assert.doesNotThrow(() =>
      assertJsonPayload([{ type: "message", data: { text: "hi", parts: [1, null, true] } }], "chat events"),
    );
    assert.doesNotThrow(() => assertJsonPayload({ id: "s1", messages: [] }, "chat session"));
  });

  it("accepts shared, non-cyclic references", () => {
    const shared = { text: "same" };
    assert.doesNotThrow(() => assertJsonPayload([shared, shared], "chat events"));
  });

  it("rejects an array that contains itself (OTTERCHAT-26)", () => {
    const events: unknown[] = [];
    events.push(events);
    assert.throws(() => assertJsonPayload(events, "chat events"), {
      message: "Invalid chat events: expected plain JSON.",
    });
  });

  it("rejects an object whose array points back to it (OTTERCHAT-27)", () => {
    const self: unknown[] = [];
    const session = { self };
    self.push(session);
    assert.throws(() => assertJsonPayload(session, "chat session"), {
      message: "Invalid chat session: expected plain JSON.",
    });
  });

  it("rejects values JSON can't encode", () => {
    assert.throws(() => assertJsonPayload({ id: BigInt(1) }, "chat event"), {
      message: "Invalid chat event: expected plain JSON.",
    });
  });
});
