import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { resolveEventIndex } from "../lib/chat/event-index.ts";

function lastEventIndexLoader(lastEventIndex: number | null | undefined) {
  let calls = 0;

  return {
    get calls() {
      return calls;
    },
    load: async () => {
      calls += 1;
      return lastEventIndex;
    },
  };
}

describe("resolveEventIndex", () => {
  it("keeps a valid client index without querying the last stored index", async () => {
    const loader = lastEventIndexLoader(9);

    assert.equal(await resolveEventIndex(0, loader.load), 0);
    assert.equal(await resolveEventIndex(42, loader.load), 42);
    assert.equal(loader.calls, 0);
  });

  it("appends after the last stored event when the index is NaN (OTTERCHAT-1H)", async () => {
    const loader = lastEventIndexLoader(4);

    assert.equal(await resolveEventIndex(Number.NaN, loader.load), 5);
    assert.equal(loader.calls, 1);
  });

  it("appends after the last stored event when the index is missing (OTTERCHAT-1H)", async () => {
    assert.equal(await resolveEventIndex(undefined, lastEventIndexLoader(4).load), 5);
    assert.equal(await resolveEventIndex(null, lastEventIndexLoader(4).load), 5);
  });

  it("starts at 0 for a chat with no stored events", async () => {
    assert.equal(await resolveEventIndex(undefined, lastEventIndexLoader(undefined).load), 0);
    assert.equal(await resolveEventIndex(Number.NaN, lastEventIndexLoader(null).load), 0);
  });

  it("rejects indexes Postgres cannot store as event_index", async () => {
    for (const invalid of [-1, 1.5, Infinity, -Infinity, 2 ** 31, "3"]) {
      assert.equal(await resolveEventIndex(invalid, lastEventIndexLoader(7).load), 8, String(invalid));
    }
  });
});
