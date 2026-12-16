import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { describe, it } from "node:test";

// `next` has no package exports map, so Node's ESM resolver needs the `.js` extension that
// Next's bundler adds for proxy.ts's `next/server` import.
registerHooks({
  resolve: (specifier, context, nextResolve) =>
    nextResolve(specifier === "next/server" ? "next/server.js" : specifier, context),
});

const { NextRequest } = await import("next/server.js");
const { proxy } = await import("../proxy.ts");

const URL_INDEX = "https://otterchat.example/index";
const ACTION_ID = "7f0123456789abcdef0123456789abcdef012345";

function request(method: string, init: { headers?: Record<string, string>; body?: BodyInit } = {}) {
  return new NextRequest(URL_INDEX, { method, headers: init.headers, body: init.body });
}

function isPassthrough(response: Response) {
  return response.headers.get("x-middleware-next") === "1";
}

describe("proxy: server-action POSTs", () => {
  it("rejects a multipart server-action POST whose $B blob reference points to a plain string field (OTTERCHAT-1Q) with 400 instead of passing it to React's decodeReply", async () => {
    const form = new FormData();
    form.set("0", '["$B1"]');
    form.set("1", "not-a-blob");
    const body = new Request(URL_INDEX, { method: "POST", body: form });
    const contentType = body.headers.get("content-type");
    assert.match(contentType ?? "", /^multipart\/form-data; boundary=/);

    const response = proxy(
      request("POST", {
        headers: { "next-action": ACTION_ID, "content-type": contentType! },
        body: await body.arrayBuffer(),
      }),
    );

    assert.equal(response.status, 400);
    assert.equal(isPassthrough(response), false);
  });

  it("rejects multipart server-action POSTs regardless of content-type casing", () => {
    const response = proxy(
      request("POST", {
        headers: { "Next-Action": ACTION_ID, "Content-Type": "Multipart/Form-Data; boundary=x" },
        body: "--x--",
      }),
    );

    assert.equal(response.status, 400);
    assert.equal(isPassthrough(response), false);
  });

  it("passes a legitimate text-encoded (JSON) server-action POST through to Next", () => {
    const response = proxy(
      request("POST", {
        headers: { "next-action": ACTION_ID, "content-type": "text/plain;charset=UTF-8" },
        body: JSON.stringify([{ chatId: "abc" }]),
      }),
    );

    assert.equal(isPassthrough(response), true);
  });
});

describe("proxy: non-action requests", () => {
  for (const method of ["GET", "HEAD"]) {
    it(`passes ${method} requests through unchanged`, () => {
      assert.equal(isPassthrough(proxy(request(method))), true);
    });
  }

  it("redirects a non-action POST to a GET with 303", () => {
    const response = proxy(request("POST", { headers: { "content-type": "multipart/form-data; boundary=x" }, body: "--x--" }));

    assert.equal(response.status, 303);
    assert.equal(response.headers.get("location"), URL_INDEX);
  });

  it("rejects other methods with 405", () => {
    const response = proxy(request("PUT", { body: "x" }));

    assert.equal(response.status, 405);
    assert.equal(response.headers.get("allow"), "GET, HEAD, POST");
  });
});
