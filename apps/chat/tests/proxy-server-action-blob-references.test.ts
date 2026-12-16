import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { describe, it } from "node:test";

// `next/server` has no package `exports`, so Node's ESM resolver needs the explicit file.
registerHooks({
  resolve: (specifier, context, nextResolve) =>
    nextResolve(specifier === "next/server" ? "next/server.js" : specifier, context),
});
const { NextRequest } = await import("next/server");
const { proxy } = await import("../proxy.ts");

const TYPED_ARRAY_TAGS = ["A", "O", "o", "U", "S", "s", "L", "l", "G", "g", "M", "m", "V"];

function serverActionPost(entries: ReadonlyArray<readonly [string, string | Blob]>) {
  const body = new FormData();
  for (const [key, value] of entries) body.append(key, value);
  return new NextRequest("http://localhost/index", {
    method: "POST",
    headers: { "Next-Action": "7f00000000000000000000000000000000000000aa" },
    body,
  });
}

async function assertRejected(entries: ReadonlyArray<readonly [string, string | Blob]>) {
  const response = await proxy(serverActionPost(entries));
  assert.equal(response.status, 400, "expected a 400 instead of forwarding to React's decoder");
  assert.equal(response.headers.get("x-middleware-next"), null);
}

async function assertForwarded(request: InstanceType<typeof NextRequest>) {
  const response = await proxy(request);
  assert.equal(response.headers.get("x-middleware-next"), "1", "expected the request to reach the action");
}

describe("proxy rejects server-action multipart bodies whose blob references would crash React's decodeReply (OTTERCHAT-1E)", () => {
  it('returns 400 for a "$o1" typed-array reference to a form field that does not exist (the Sentry crash)', async () => {
    await assertRejected([["0", '["$o1"]']]);
  });

  for (const tag of TYPED_ARRAY_TAGS) {
    it(`returns 400 for a missing "$${tag}" typed-array reference`, async () => {
      await assertRejected([["0", `["$${tag}1"]`]]);
    });
  }

  for (const reference of ["$o1F", "$o", "$o+1"]) {
    it(`returns 400 for "${reference}", which React's parseInt(id, 16) resolves to a missing field`, async () => {
      await assertRejected([["0", JSON.stringify([reference])]]);
    });
  }

  it("returns 400 for a missing typed-array reference nested inside an outlined model part", async () => {
    await assertRejected([
      ["0", '[{"chatId":"$1"}]'],
      ["1", '{"bytes":"$Va"}'],
    ]);
  });

  it("returns 400 when a typed-array reference points at a string field instead of a Blob", async () => {
    await assertRejected([
      ["0", '["$A1"]'],
      ["1", "not a blob"],
    ]);
  });

  it("returns 400 when a string field shadows a later Blob with the same name", async () => {
    await assertRejected([
      ["1", "not a blob"],
      ["1", new Blob([new Uint8Array([1, 2])])],
      ["0", '["$o1"]'],
    ]);
  });

  it('returns 400 for a missing "$B" blob reference', async () => {
    await assertRejected([["0", '["$B1"]']]);
  });

  it("returns 400 when the referenced Blob is sent after the part that references it", async () => {
    await assertRejected([
      ["0", '["$o1"]'],
      ["1", new Blob([new Uint8Array([1, 2])])],
    ]);
  });
});

describe("proxy still forwards well-formed server-action POSTs", () => {
  it("forwards typed-array and blob references whose Blobs precede them, as React's encoder sends them", async () => {
    await assertForwarded(
      serverActionPost([
        ["1", new Blob([new Uint8Array([1, 2])])],
        ["2", new Blob(["file"])],
        ["0", '["$o1", "$B2"]'],
      ]),
    );
  });

  it('forwards escaped "$$" strings that only look like references', async () => {
    await assertForwarded(serverActionPost([["0", '["$$o1"]']]));
  });

  it('forwards FormData arguments ("$K") whose user fields merely contain reference-like text', async () => {
    await assertForwarded(
      serverActionPost([
        ["1_note", '["$B2"]'],
        ["0", '["$K1"]'],
      ]),
    );
  });

  it("forwards plain-text server-action bodies without parsing them", async () => {
    await assertForwarded(
      new NextRequest("http://localhost/", {
        method: "POST",
        headers: { "Next-Action": "7f00000000000000000000000000000000000000aa", "Content-Type": "text/plain" },
        body: '["$o1"]',
      }),
    );
  });
});
