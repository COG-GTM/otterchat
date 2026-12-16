import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import {
  hasInvalidTypedArrayReference,
  isMalformedServerActionBody,
} from "../lib/server-action-body.ts";

type Field = string | { blob: number[] };
type Case = { name: string; fields: [string, Field][] };

const TYPED_ARRAY_TAGS = ["A", "O", "o", "U", "S", "s", "L", "l", "G", "g", "M", "m", "V"];

const crashingBodies: Case[] = [
  { name: "OTTERCHAT-1Z: root model ['$A1'] with no field 1", fields: [["0", '["$A1"]']] },
  ...TYPED_ARRAY_TAGS.map((tag): Case => ({
    name: `'$${tag}1' typed-array reference with no field 1`,
    fields: [["0", `["$${tag}1"]`]],
  })),
  {
    name: "'$A1' typed-array reference whose field 1 is a string, not a Blob",
    fields: [["0", '["$A1"]'], ["1", "not a blob"]],
  },
  {
    name: "'$A1' typed-array reference whose Blob field 1 arrives after the referencing root field",
    fields: [["0", '["$A1"]'], ["1", { blob: [1, 2] }]],
  },
  {
    name: "hex id '$Aa' pointing at missing field 10",
    fields: [["a", { blob: [1] }], ["0", '["$Aa"]']],
  },
  {
    name: "missing typed-array reference nested in an outlined model",
    fields: [["1", '{"nested":{"bytes":["$o2"]}}'], ["0", '["$1"]']],
  },
];

const validBodies: Case[] = [
  // React's client appends each Blob before the model that references it, and the root field last.
  {
    name: "'$A1' typed-array reference backed by an earlier Blob in field 1",
    fields: [["1", { blob: [1, 2] }], ["0", '["$A1"]']],
  },
  {
    name: "'$o2' reference in an outlined model backed by an earlier Blob",
    fields: [["2", { blob: [3] }], ["1", '{"x":"$o2"}'], ["0", '["$1"]']],
  },
  { name: "escaped '$$A1' string literal", fields: [["0", '["$$A1"]']] },
  { name: "plain string and number arguments", fields: [["0", '["hello",1]']] },
  { name: "FormData argument entry whose user value looks like a reference", fields: [["0", '["$K1"]'], ["_1_q", '"$A9"']] },
];

function toFormData(fields: Case["fields"]): FormData {
  const formData = new FormData();
  for (const [key, value] of fields) {
    formData.append(key, typeof value === "string" ? value : new Blob([new Uint8Array(value.blob)]));
  }
  return formData;
}

function serverActionRequest(body: BodyInit, headers: Record<string, string> = {}): Request {
  return new Request("http://localhost/", {
    method: "POST",
    headers: { "next-action": "0123456789abcdef", ...headers },
    body,
  });
}

describe("multipart server-action bodies with a missing typed-array reference (OTTERCHAT-1Z)", () => {
  for (const { name, fields } of crashingBodies) {
    it(`rejects ${name}`, async () => {
      assert.equal(hasInvalidTypedArrayReference(toFormData(fields)), true);
      assert.equal(await isMalformedServerActionBody(serverActionRequest(toFormData(fields))), true);
    });
  }

  for (const { name, fields } of validBodies) {
    it(`forwards ${name}`, async () => {
      assert.equal(hasInvalidTypedArrayReference(toFormData(fields)), false);
      assert.equal(await isMalformedServerActionBody(serverActionRequest(toFormData(fields))), false);
    });
  }

  it("forwards a valid argument holding a 150,000-element array without overflowing the stack", async () => {
    const fields: Case["fields"] = [["0", JSON.stringify([new Array(150_000).fill(0)])]];
    assert.equal(hasInvalidTypedArrayReference(toFormData(fields)), false);
    assert.equal(await isMalformedServerActionBody(serverActionRequest(toFormData(fields))), false);
  });

  it("forwards non-multipart server-action bodies untouched (JSON-encoded action args)", async () => {
    const request = serverActionRequest('["$A1"]', { "content-type": "text/plain;charset=UTF-8" });
    assert.equal(await isMalformedServerActionBody(request), false);
  });

  it("leaves the original request body readable for Next's action handler", async () => {
    const request = serverActionRequest(toFormData([["1", { blob: [7] }], ["0", '["$A1"]']]));
    await isMalformedServerActionBody(request);
    assert.equal((await request.formData()).get("0"), '["$A1"]');
  });

  it("proxy.ts returns 400 for malformed server-action bodies before forwarding Next-Action requests", () => {
    const source = readFileSync(new URL("../proxy.ts", import.meta.url), "utf8");
    assert.match(
      source,
      /import\s*\{\s*isMalformedServerActionBody\s*\}\s*from\s*["'](?:\.\/|@\/)lib\/server-action-body["']/,
    );
    assert.match(
      source,
      /if\s*\(\s*headers\.has\("next-action"\)\s*\)\s*\{\s*if\s*\(\s*await\s+isMalformedServerActionBody\(request\)\s*\)\s*\{\s*return\s+new\s+NextResponse\(null,\s*\{\s*status:\s*400\s*\}\)/,
      "proxy must check isMalformedServerActionBody(request) and return a 400 before NextResponse.next() for Next-Action requests",
    );
  });

  it("matches Next's Node decoder: rejected bodies crash decodeReplyFromBusboy with a TypeError, forwarded bodies decode", () => {
    // React's server decoder only loads under the react-server condition, so run it in a child process.
    const script = `
      import { createRequire } from "node:module";
      const require = createRequire(process.cwd() + "/package.json");
      const { decodeReplyFromBusboy } = require("next/dist/compiled/react-server-dom-turbopack/server.node");
      const busboy = require("next/dist/compiled/busboy");
      const results = [];
      for (const fields of JSON.parse(process.argv[1])) {
        const formData = new FormData();
        for (const [k, v] of fields) formData.append(k, typeof v === "string" ? v : new Blob([new Uint8Array(v.blob)]));
        const body = new Response(formData);
        const stream = busboy({ headers: { "content-type": body.headers.get("content-type") } });
        const failed = new Promise((_, reject) => stream.on("error", reject));
        const decoded = decodeReplyFromBusboy(stream, {});
        stream.end(Buffer.from(await body.arrayBuffer()));
        try { await Promise.race([decoded, failed]); results.push("ok"); }
        catch (error) { results.push(error.constructor.name + ": " + error.message); }
      }
      console.log(JSON.stringify(results));
    `;
    const cases = [...crashingBodies, ...validBodies];
    const child = spawnSync(
      process.execPath,
      ["--conditions=react-server", "--input-type=module", "-e", script, JSON.stringify(cases.map((c) => c.fields))],
      { cwd: fileURLToPath(new URL("..", import.meta.url)), encoding: "utf8" },
    );
    assert.equal(child.status, 0, child.stderr);
    const results: string[] = JSON.parse(child.stdout);
    cases.forEach(({ name }, i) => {
      if (i < crashingBodies.length) {
        assert.match(results[i], /^TypeError: .*arrayBuffer/, `the decoder should crash on ${name}`);
      } else {
        assert.equal(results[i], "ok", `the decoder should decode ${name}`);
      }
    });
  });
});
