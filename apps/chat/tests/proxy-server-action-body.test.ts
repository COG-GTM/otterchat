import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { describe, it } from "node:test";

// `next/server` has no package exports map, so Node's ESM resolver needs the `.js` extension.
registerHooks({
  resolve: (specifier, context, nextResolve) =>
    nextResolve(specifier === "next/server" ? "next/server.js" : specifier, context),
});

const { NextRequest } = await import("next/server.js");
const { proxy } = await import("../proxy.ts");

const ACTION_ID = "7f0123456789abcdef0123456789abcdef01234567";
const URL_INDEX = "https://otterchat.cognitiongtm.app/index";

function isForwarded(response: Response) {
  return response.headers.get("x-middleware-next") === "1";
}

function serverActionPost(body: BodyInit, contentType?: string) {
  const headers = new Headers({ "next-action": ACTION_ID });
  if (contentType) headers.set("content-type", contentType);
  return new NextRequest(URL_INDEX, { method: "POST", headers, body });
}

describe("proxy: server action request bodies (OTTERCHAT-16)", () => {
  it("rejects a non-multipart server action POST with a non-JSON body (`malformed`) with 400 instead of forwarding it", async () => {
    const response = await proxy(serverActionPost("malformed", "text/plain;charset=UTF-8"));
    assert.equal(response.status, 400);
    assert.equal(isForwarded(response), false);
  });

  it("rejects a non-JSON server action body sent without a content-type with 400", async () => {
    // A byte body (unlike a string) does not get an implicit `text/plain` content-type.
    const request = serverActionPost(new TextEncoder().encode("malformed"));
    assert.equal(request.headers.get("content-type"), null);
    const response = await proxy(request);
    assert.equal(response.status, 400);
    assert.equal(isForwarded(response), false);
  });

  it("rejects a BOM-prefixed JSON body with 400, since Next's action handler keeps the BOM and fails to parse it", async () => {
    const response = await proxy(serverActionPost('\uFEFF["hi"]', "text/plain;charset=UTF-8"));
    assert.equal(response.status, 400);
    assert.equal(isForwarded(response), false);
  });

  it("forwards non-multipart server action POSTs whose body is a valid encodeReply JSON string", async () => {
    for (const body of ["[]", '["hi"]', '["$K1"]']) {
      const response = await proxy(serverActionPost(body, "text/plain;charset=UTF-8"));
      assert.equal(isForwarded(response), true, `expected ${body} to be forwarded`);
    }
  });

  it("forwards multipart server action POSTs without inspecting the body", async () => {
    const form = new FormData();
    form.set("1_$ACTION_ID_x", "");
    form.set("0", '["$K1"]');
    const request = new NextRequest(URL_INDEX, {
      method: "POST",
      headers: { "next-action": ACTION_ID },
      body: form,
    });
    assert.match(request.headers.get("content-type") ?? "", /^multipart\/form-data/);
    assert.equal(isForwarded(await proxy(request)), true);
  });

  it("forwards urlencoded server action POSTs, which Next answers with 404 without parsing the body", async () => {
    const response = await proxy(serverActionPost("malformed", "application/x-www-form-urlencoded"));
    assert.equal(isForwarded(response), true);
  });
});

describe("proxy: existing method handling", () => {
  it("forwards GET and HEAD requests", async () => {
    for (const method of ["GET", "HEAD"]) {
      const response = await proxy(new NextRequest(URL_INDEX, { method }));
      assert.equal(isForwarded(response), true, `expected ${method} to be forwarded`);
    }
  });

  it("redirects non-action POSTs to a GET with 303", async () => {
    const response = await proxy(new NextRequest(URL_INDEX, { method: "POST", body: "malformed" }));
    assert.equal(response.status, 303);
    assert.equal(response.headers.get("location"), URL_INDEX);
  });

  it("rejects other methods with 405 and an Allow header", async () => {
    for (const method of ["PUT", "PATCH", "DELETE"]) {
      const response = await proxy(new NextRequest(URL_INDEX, { method, body: "x" }));
      assert.equal(response.status, 405, `expected ${method} to be rejected`);
      assert.equal(response.headers.get("allow"), "GET, HEAD, POST");
    }
  });
});
