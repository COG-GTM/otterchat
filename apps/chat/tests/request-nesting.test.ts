import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import {
  exceedsNestingDepth,
  isServerActionBodyTooDeep,
  MAX_SERVER_ACTION_NESTING_DEPTH,
} from "../lib/request-nesting.ts";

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

describe("isServerActionBodyTooDeep", () => {
  const actionRequest = (body: BodyInit, headers: Record<string, string> = {}) =>
    new Request("http://localhost/", { method: "POST", body, headers: { "Next-Action": "abc", ...headers } });

  const multipart = (fields: Record<string, string>) => {
    const boundary = "testboundary";
    const parts = Object.entries(fields).map(
      ([name, value]) => `--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`,
    );
    return actionRequest(parts.join("") + `--${boundary}--\r\n`, {
      "Content-Type": `multipart/form-data; boundary=${boundary}`,
    });
  };

  it("rejects the OTTERCHAT-25 payload (20k nested arrays)", async () => {
    assert.equal(await isServerActionBodyTooDeep(actionRequest(nested(20_000))), true);
  });

  it("accepts a normal action payload and leaves the original body readable", async () => {
    const body = JSON.stringify([{ chatId: "abc", events: [{ type: "message", parts: [{ text: "hi [}" }] }] }]);
    const request = actionRequest(body);
    assert.equal(await isServerActionBodyTooDeep(request), false);
    assert.equal(await request.text(), body);
  });

  it("checks multipart fields independently so a stray quote cannot hide a deep field", async () => {
    assert.equal(await isServerActionBodyTooDeep(multipart({ "9": '"', "0": nested(20_000) })), true);
  });

  it("accepts normal multipart actions", async () => {
    const request = multipart({ "0": '["$K1"]', "1_name": "otter" });
    assert.equal(await isServerActionBodyTooDeep(request), false);
    assert.match(await request.text(), /otter/);
  });

  it("rejects malformed multipart bodies", async () => {
    const request = actionRequest("not multipart", { "Content-Type": "multipart/form-data; boundary=x" });
    assert.equal(await isServerActionBodyTooDeep(request), true);
  });
});

describe("proxy applies the guard to server-action POSTs", () => {
  // proxy.ts imports `next/server`, which plain `node --test` cannot resolve, so check the wiring in source.
  const source = readFileSync(new URL("../proxy.ts", import.meta.url), "utf8");

  it("rejects too-deep Next-Action bodies with 400", () => {
    assert.match(source, /headers\.has\("next-action"\)\)\s*\{\s*if \(await isServerActionBodyTooDeep\(request\)\)\s*\{\s*return new NextResponse\([^)]*status: 400/);
  });
});
