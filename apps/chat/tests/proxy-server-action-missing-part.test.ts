import assert from "node:assert/strict";
import { createRequire, registerHooks } from "node:module";
import { describe, it } from "node:test";

// `next/server` has no package exports map, so Node's ESM resolver needs the `.js` extension.
registerHooks({
  resolve: (specifier, context, nextResolve) =>
    nextResolve(specifier === "next/server" ? "next/server.js" : specifier, context),
});

const { NextRequest } = await import("next/server.js");
const { proxy } = await import("../proxy.ts");

// The React client the app ships, so the pass-through cases use real `encodeReply` output.
const { encodeReply } = createRequire(import.meta.url)(
  "next/dist/compiled/react-server-dom-webpack/client.node",
) as { encodeReply: (value: unknown) => Promise<string | FormData> };

const ACTION_ID = "7f0123456789abcdef0123456789abcdef01234567";
const URL_INDEX = "https://otterchat.cognitiongtm.app/index";

function isForwarded(response: Response) {
  return response.headers.get("x-middleware-next") === "1";
}

function serverActionPost(body: string | FormData) {
  const headers = new Headers({ "next-action": ACTION_ID });
  if (typeof body === "string") headers.set("content-type", "text/plain;charset=UTF-8");
  return new NextRequest(URL_INDEX, { method: "POST", headers, body });
}

function multipart(fields: Record<string, string | Blob>) {
  const form = new FormData();
  for (const [name, value] of Object.entries(fields)) form.append(name, value);
  return form;
}

async function assertRejected(body: string | FormData, label: string) {
  const response = await proxy(serverActionPost(body));
  assert.equal(response.status, 400, `expected ${label} to be rejected with 400`);
  assert.equal(isForwarded(response), false, `expected ${label} not to reach Next's action handler`);
}

async function assertForwarded(body: string | FormData, label: string) {
  const response = await proxy(serverActionPost(body));
  assert.equal(isForwarded(response), true, `expected ${label} to be forwarded to Next`);
}

describe('proxy: server-action bodies that reference a missing part ("Connection closed.", OTTERCHAT-1J)', () => {
  it('rejects a text body `["$1"]` with 400, since a text body only supplies part 0 and decodeReply would 500 with "Connection closed."', async () => {
    await assertRejected('["$1"]', '["$1"]');
  });

  it("rejects text bodies using any other part-referencing tag (promise, server ref, Map, Set, iterator, path, nested)", async () => {
    for (const body of ['["$@1"]', '["$h1"]', '["$Q1"]', '["$W1"]', '["$i1"]', '["$1:a:b"]', '[{"a":["$a"]}]', '"$2"', '["$"]', '["$zz"]']) {
      await assertRejected(body, body);
    }
  });

  it("rejects a multipart body whose part 0 references a part that was not sent", async () => {
    await assertRejected(multipart({ "0": '["$Q1"]' }), "multipart missing part 1");
  });

  it("rejects a multipart body with no part 0 (the root decodeReply always reads)", async () => {
    await assertRejected(multipart({ "1": '["hi"]' }), "multipart missing part 0");
  });

  it("rejects a multipart body whose referenced part is a file instead of a string field", async () => {
    await assertRejected(multipart({ "0": '["$1"]', "1": new Blob(['["hi"]']) }), "multipart part 1 as a file");
  });

  it("rejects a multipart body whose supplied part references another missing part", async () => {
    await assertRejected(multipart({ "0": '["$1"]', "1": '{"next":"$2"}' }), "multipart missing nested part 2");
  });
});

describe("proxy: well-formed server-action bodies still reach Next", () => {
  it("forwards real encodeReply text bodies for this app's action arguments", async () => {
    const shared = { type: "text", text: "hi" };
    const argLists: unknown[][] = [
      [],
      [{ pendingUserMessage: "hello" }],
      ["chat-id"],
      [{ chatId: "chat-id", message: "$not a reference" }],
      // Repeated objects encode as `$0:...` path references back into part 0.
      [{ chatId: "chat-id", events: [shared, shared], session: { at: new Date(0), missing: undefined } }],
    ];
    for (const args of argLists) {
      const body = await encodeReply(args);
      assert.equal(typeof body, "string");
      await assertForwarded(body, JSON.stringify(body));
    }
  });

  it("forwards real encodeReply multipart bodies whose referenced parts are all present", async () => {
    const body = await encodeReply([new Map([["a", new Set(["b"])]])]);
    assert.ok(body instanceof FormData);
    await assertForwarded(body, "multipart Map/Set reply");
  });

  it("forwards a valid text body with a very wide argument array (no call-stack overflow while scanning it)", async () => {
    const body = JSON.stringify([{ chatId: "chat-id", events: Array.from({ length: 300_000 }, (_, i) => i) }]);
    await assertForwarded(body, "a 300k-element events array");
  });

  it("forwards `$` strings that are not part references (escapes, dates, scalars, temporary refs)", async () => {
    const body = '["$$1","$D1970-01-01T00:00:00.000Z","$undefined","$n1","$Infinity","$-0","$NaN","$T","$K1","$0"]';
    await assertForwarded(body, body);
  });

  it("leaves non-JSON and urlencoded action bodies to Next (handled separately)", async () => {
    await assertForwarded("malformed", "a non-JSON body");
    const response = await proxy(
      new NextRequest(URL_INDEX, {
        method: "POST",
        headers: { "next-action": ACTION_ID, "content-type": "application/x-www-form-urlencoded" },
        body: "0=%5B%22%241%22%5D",
      }),
    );
    assert.equal(isForwarded(response), true);
  });
});
