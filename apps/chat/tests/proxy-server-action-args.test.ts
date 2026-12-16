import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { describe, it } from "node:test";

import type { NextRequest as NextRequestType } from "next/server";

// `next/server` has no package exports map, so Node's ESM resolver needs the `.js` extension.
registerHooks({
  resolve: (specifier, context, nextResolve) =>
    nextResolve(specifier === "next/server" ? "next/server.js" : specifier, context),
});

const { NextRequest } = await import("next/server.js");
const { proxy } = await import("../proxy.ts");

const ACTION_ID = "7f0123456789abcdef0123456789abcdef01234567";
const INDEX_URL = "https://otterchat.example/index";

function serverActionPost(body: BodyInit, contentType: string | null = "text/plain;charset=UTF-8") {
  const headers = new Headers({ "next-action": ACTION_ID });
  if (contentType) headers.set("content-type", contentType);
  return new NextRequest(INDEX_URL, { method: "POST", headers, body });
}

function isForwardedToNext(response: Response) {
  return response.headers.get("x-middleware-next") === "1";
}

async function assertRejected(body: string) {
  const response = await proxy(serverActionPost(body));
  assert.equal(response.status, 400, `expected body ${body} to be rejected with 400`);
  assert.equal(isForwardedToNext(response), false, `expected body ${body} not to reach Next's action handler`);
}

async function assertForwarded(request: NextRequestType, label: string, expectedBody?: string) {
  const response = await proxy(request);
  assert.equal(isForwardedToNext(response), true, `expected ${label} to be forwarded to Next`);
  if (expectedBody !== undefined) {
    assert.equal(await request.text(), expectedBody, `expected ${label} to stay readable for Next`);
  }
}

describe("proxy: non-multipart server action bodies must decode to an argument array (OTTERCHAT-1A)", () => {
  it("rejects JSON primitive bodies (\"abc\", 1, true) with 400 instead of letting action.apply throw `CreateListFromArrayLike called on non-object`", async () => {
    for (const body of ['"abc"', "1", "true", "false", "0"]) {
      await assertRejected(body);
    }
  });

  it("rejects a JSON null body with 400 instead of letting Next throw `Cannot read properties of null (reading 'length')`", async () => {
    await assertRejected("null");
  });

  it("rejects a JSON object body ({}) with 400, since an object is not an argument list", async () => {
    await assertRejected("{}");
    await assertRejected('{"0":"x","length":1}');
  });

  it("rejects primitive bodies sent without a content-type header", async () => {
    const response = await proxy(serverActionPost(new TextEncoder().encode('"abc"'), null));
    assert.equal(response.status, 400);
    assert.equal(isForwardedToNext(response), false);
  });

  it("forwards non-multipart server action bodies that are top-level JSON arrays ([] and [{...}])", async () => {
    for (const body of ["[]", '["hi"]', '[{"chatId":"abc","favorite":true}]', ' ["$K1"] ']) {
      await assertForwarded(serverActionPost(body), `array body ${body}`, body);
    }
  });

  it("forwards bodies over Next's 1 MB server action limit unparsed, leaving them to Next's own body size check", async () => {
    const oversizedPrimitive = `"${"a".repeat(1024 * 1024)}"`;
    await assertForwarded(serverActionPost(oversizedPrimitive), "oversized body", oversizedPrimitive);
  });

  it("forwards multipart server action POSTs without inspecting the body", async () => {
    const form = new FormData();
    form.set("1_$ACTION_ID_x", "");
    form.set("0", '["$K1"]');
    const request = new NextRequest(INDEX_URL, {
      method: "POST",
      headers: { "next-action": ACTION_ID },
      body: form,
    });
    assert.match(request.headers.get("content-type") ?? "", /^multipart\/form-data/);
    await assertForwarded(request, "multipart body");
  });

  it("forwards urlencoded server action POSTs, which Next answers with 404 without decoding", async () => {
    await assertForwarded(serverActionPost("a=1", "application/x-www-form-urlencoded"), "urlencoded body");
  });
});

describe("proxy: non-action request handling is unchanged", () => {
  it("forwards GET and HEAD requests", async () => {
    for (const method of ["GET", "HEAD"]) {
      await assertForwarded(new NextRequest(INDEX_URL, { method }), method);
    }
  });

  it("redirects non-action POSTs to a GET with 303", async () => {
    const response = await proxy(new NextRequest(INDEX_URL, { method: "POST", body: '"abc"' }));
    assert.equal(response.status, 303);
    assert.equal(response.headers.get("location"), INDEX_URL);
  });

  it("rejects other methods with 405 and an Allow header", async () => {
    const response = await proxy(new NextRequest(INDEX_URL, { method: "PUT", body: "x" }));
    assert.equal(response.status, 405);
    assert.equal(response.headers.get("allow"), "GET, HEAD, POST");
  });
});
