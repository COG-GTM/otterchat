import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import { exceedsNestingDepth, MAX_SERVER_ACTION_NESTING_DEPTH } from "../lib/request-nesting.ts";

const nested = (depth: number) => "[".repeat(depth) + "]".repeat(depth);

describe("exceedsNestingDepth", () => {
  it("allows payloads at the limit", () => {
    assert.equal(exceedsNestingDepth(nested(MAX_SERVER_ACTION_NESTING_DEPTH), MAX_SERVER_ACTION_NESTING_DEPTH), false);
  });

  it("rejects payloads one level past the limit", () => {
    assert.equal(exceedsNestingDepth(nested(MAX_SERVER_ACTION_NESTING_DEPTH + 1), MAX_SERVER_ACTION_NESTING_DEPTH), true);
  });

  it("counts objects and arrays together", () => {
    assert.equal(exceedsNestingDepth('{"a":[{"b":[1]}]}', 3), true);
    assert.equal(exceedsNestingDepth('{"a":[{"b":[1]}]}', 4), false);
  });

  it("ignores brackets and escaped quotes inside strings", () => {
    const text = JSON.stringify(["[[[[[[[[ \"{{{{ \\ ]]]]"]);
    assert.equal(exceedsNestingDepth(text, 1), false);
  });

  it("handles empty and unbalanced bodies", () => {
    assert.equal(exceedsNestingDepth("", 1), false);
    assert.equal(exceedsNestingDepth("]]]]}}}}[", 1), false);
  });
});

describe("proxy applies the nesting guard to server-action POSTs", () => {
  // proxy.ts imports `next/server`, which plain `node --test` cannot resolve, so check the wiring in source.
  const source = readFileSync(new URL("../proxy.ts", import.meta.url), "utf8");

  it("checks the Next-Action body depth and rejects it with 400", () => {
    assert.match(
      source,
      /headers\.has\("next-action"\)\)\s*\{[\s\S]*?exceedsNestingDepth\(body, MAX_SERVER_ACTION_NESTING_DEPTH\)[\s\S]*?status: 400/,
    );
  });

  it("rejects the OTTERCHAT-25 payload (20k nested arrays)", () => {
    assert.equal(exceedsNestingDepth(nested(20_000), MAX_SERVER_ACTION_NESTING_DEPTH), true);
  });
});
