import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { describe, it } from "node:test";

import { getRedirectUrl } from "next/experimental/testing/server.js";
import { NextRequest } from "next/server.js";

// `next` has no exports map, so plain Node can't resolve proxy.ts's bundler-style `next/server` import.
registerHooks({
  resolve: (specifier, context, nextResolve) =>
    nextResolve(specifier === "next/server" ? "next/server.js" : specifier, context),
});
const { proxy } = await import("../proxy.ts");

const ACTION_ID = "40dbd6a162335b8701bf9586571b936f559d10dd26";
// Mirrors MAX_ACTION_BODY_DEPTH in proxy.ts; React's decodeReply overflows the stack at ~5000.
const MAX_DEPTH = 256;
const OVERFLOW_DEPTH = 5000;

const nestedArrays = (depth: number) => "[".repeat(depth) + "]".repeat(depth);
const nestedObjects = (depth: number) => `[${'{"a":'.repeat(depth - 1)}1${"}".repeat(depth - 1)}]`;

// Field i holds `depth` nested arrays around a "$<hex(i + 1)>" reference to field i + 1.
function referenceChain(length: number, depth: number) {
  const fields: Record<string, string> = {};
  for (let i = 0; i < length; i++) {
    fields[String(i)] = "[".repeat(depth) + `"$${(i + 1).toString(16)}"` + "]".repeat(depth);
  }
  fields[String(length)] = "1";
  return fields;
}

function actionRequest(body: BodyInit, contentType?: string) {
  const headers: Record<string, string> = { "next-action": ACTION_ID };
  if (contentType) headers["content-type"] = contentType;
  return new NextRequest("https://otterchat.example/index", { method: "POST", headers, body });
}

function multipartActionRequest(fields: Record<string, string>) {
  const form = new FormData();
  for (const [name, value] of Object.entries(fields)) form.append(name, value);
  return actionRequest(form);
}

function isPassThrough(response: Response) {
  return response.headers.get("x-middleware-next") === "1";
}

async function assertRejectedAsTooDeep(request: NextRequest) {
  const response = await proxy(request);
  assert.equal(isPassThrough(response), false, "deeply nested action body must not reach React's decodeReply");
  assert.equal(response.status, 400);
}

describe("proxy rejects server-action bodies nested deep enough to overflow decodeReply's stack (OTTERCHAT-25)", () => {
  it("rejects a text/plain body of 5000 nested arrays with 400 instead of a RangeError 500", async () => {
    await assertRejectedAsTooDeep(actionRequest(nestedArrays(OVERFLOW_DEPTH), "text/plain;charset=UTF-8"));
  });

  it("rejects a text/plain body of 5000 nested objects with 400", async () => {
    await assertRejectedAsTooDeep(actionRequest(nestedObjects(OVERFLOW_DEPTH), "text/plain;charset=UTF-8"));
  });

  it("rejects a deeply nested body sent without a content-type", async () => {
    await assertRejectedAsTooDeep(actionRequest(new TextEncoder().encode(nestedArrays(OVERFLOW_DEPTH))));
  });

  it("rejects a multipart body whose root model field `0` is deeply nested", async () => {
    await assertRejectedAsTooDeep(multipartActionRequest({ "0": nestedObjects(OVERFLOW_DEPTH) }));
  });

  it("rejects a multipart body whose outlined model field (String(partId) key) is deeply nested", async () => {
    await assertRejectedAsTooDeep(multipartActionRequest({ "0": '["$@a"]', "10": nestedArrays(OVERFLOW_DEPTH) }));
  });

  it("rejects deep model fields under any key React can resolve, e.g. `$@zz` -> parseInt NaN -> field `NaN`", async () => {
    await assertRejectedAsTooDeep(multipartActionRequest({ "0": '["$@zz"]', NaN: nestedArrays(OVERFLOW_DEPTH) }));
  });

  it("rejects a chain of 1000 shallow multipart model fields that each reference the next ($1 -> $2 -> ...)", async () => {
    await assertRejectedAsTooDeep(multipartActionRequest(referenceChain(1000, 1)));
  });

  it("rejects multipart fields whose bracket depth plus reference depth exceeds the limit", async () => {
    await assertRejectedAsTooDeep(multipartActionRequest(referenceChain(200, 50)));
  });

  it("follows references written with JSON escapes (\\u0024 decodes to $)", async () => {
    const fields = Object.fromEntries(
      Object.entries(referenceChain(1000, 1)).map(([name, value]) => [name, value.replace('"$', '"\\u0024')]),
    );
    await assertRejectedAsTooDeep(multipartActionRequest(fields));
  });

  it("rejects a chain of 1000 bare top-level references (\"$1\" -> \"$2\" -> ...) with no brackets at all", async () => {
    await assertRejectedAsTooDeep(multipartActionRequest(referenceChain(1000, 0)));
  });

  it("checks the first value of a duplicated model field, which is the one React decodes", async () => {
    const form = new FormData();
    form.append("1", nestedArrays(OVERFLOW_DEPTH));
    form.append("1", "1");
    form.append("0", '["$1"]');
    await assertRejectedAsTooDeep(actionRequest(form));
  });

  it("rejects a multipart body it cannot parse, since its depth cannot be checked", async () => {
    const body = "--b\r\ncontent-disposition: form-data; name=\"0\"\r\n\r\n" + nestedArrays(OVERFLOW_DEPTH);
    await assertRejectedAsTooDeep(actionRequest(body, "multipart/form-data; boundary=b"));
  });

  it("rejects one level past the depth limit and accepts exactly the limit", async () => {
    await assertRejectedAsTooDeep(actionRequest(nestedArrays(MAX_DEPTH + 1), "text/plain;charset=UTF-8"));
    assert.equal(isPassThrough(await proxy(actionRequest(nestedArrays(MAX_DEPTH), "text/plain;charset=UTF-8"))), true);
  });
});

describe("proxy passes legitimate server-action bodies through to Next", () => {
  it("passes a realistic claimAnonChatAction payload through", async () => {
    const payload = JSON.stringify([
      {
        title: "Weather in SF",
        session: { id: "s1", state: { messages: [{ role: "user", content: [{ type: "text", text: "hi" }] }] } },
        events: [{ type: "tool-call", input: { location: { city: "SF", coords: [37.7, -122.4] } } }],
      },
    ]);
    const request = actionRequest(payload, "text/plain;charset=UTF-8");
    assert.equal(isPassThrough(await proxy(request)), true);
    assert.equal(await request.text(), payload, "proxy must leave the body readable for Next's decoder");
  });

  it("ignores brackets inside JSON strings when measuring depth", async () => {
    const payload = JSON.stringify([{ title: "[".repeat(OVERFLOW_DEPTH) + '\\"{'.repeat(OVERFLOW_DEPTH) }]);
    assert.equal(isPassThrough(await proxy(actionRequest(payload, "text/plain;charset=UTF-8"))), true);
  });

  it("passes a shallow multipart body through, ignoring bracket-heavy raw FormData values", async () => {
    const request = multipartActionRequest({ "0": '["$K1"]', "1_message": "[".repeat(OVERFLOW_DEPTH) });
    assert.equal(isPassThrough(await proxy(request)), true);
    assert.equal((await request.formData()).get("0"), '["$K1"]', "proxy must leave the body readable for Next's decoder");
  });

  it("passes a shallow multipart body with a few model references through", async () => {
    assert.equal(isPassThrough(await proxy(multipartActionRequest(referenceChain(20, 3)))), true);
  });

  it("passes a multipart body with cyclic model references through without hanging", async () => {
    const response = await proxy(multipartActionRequest({ "0": '["$1"]', "1": '["$0"]' }));
    assert.equal(isPassThrough(response), true);
  });

  it("leaves malformed JSON to Next instead of rejecting it as too deep", async () => {
    assert.equal(isPassThrough(await proxy(actionRequest("malformed", "text/plain;charset=UTF-8"))), true);
  });
});

describe("proxy page-route methods", () => {
  it("passes GET and HEAD through", async () => {
    for (const method of ["GET", "HEAD"]) {
      const response = await proxy(new NextRequest("https://otterchat.example/", { method }));
      assert.equal(isPassThrough(response), true);
    }
  });

  it("redirects non-action POSTs with 303, even with a deeply nested body", async () => {
    const response = await proxy(
      new NextRequest("https://otterchat.example/index", { method: "POST", body: nestedArrays(OVERFLOW_DEPTH) }),
    );
    assert.equal(response.status, 303);
    assert.equal(getRedirectUrl(response), "https://otterchat.example/index");
  });

  it("rejects other methods with 405", async () => {
    const response = await proxy(new NextRequest("https://otterchat.example/", { method: "PUT" }));
    assert.equal(response.status, 405);
    assert.equal(response.headers.get("allow"), "GET, HEAD, POST");
  });
});
