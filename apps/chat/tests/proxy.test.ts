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

function actionRequest(body: BodyInit, contentType: string) {
  return new NextRequest("https://otterchat.example/index", {
    method: "POST",
    headers: { "next-action": ACTION_ID, "content-type": contentType },
    body,
  });
}

function isPassThrough(response: Response) {
  return response.headers.get("x-middleware-next") === "1";
}

describe("proxy server-action bodies", () => {
  it("rejects a non-JSON server-action body with 400 instead of letting Next throw a SyntaxError (OTTERCHAT-16)", async () => {
    const response = await proxy(actionRequest("malformed", "text/plain;charset=UTF-8"));
    assert.equal(response.status, 400);
    assert.equal(isPassThrough(response), false);
  });

  it("rejects empty and missing-content-type action bodies that are not JSON", async () => {
    assert.equal((await proxy(actionRequest("", "text/plain"))).status, 400);
    const noType = new NextRequest("https://otterchat.example/", {
      method: "POST",
      headers: { "next-action": ACTION_ID },
      body: new TextEncoder().encode("{not json"),
    });
    assert.equal(noType.headers.has("content-type"), false);
    assert.equal((await proxy(noType)).status, 400);
  });

  it("passes JSON-encoded server-action bodies through", async () => {
    const response = await proxy(actionRequest('[{"title":"hi"}]', "text/plain;charset=UTF-8"));
    assert.equal(isPassThrough(response), true);
  });

  it("rejects JSON with a UTF-8 BOM, which Next's decoder can't parse", async () => {
    const response = await proxy(actionRequest('\uFEFF[{"title":"hi"}]', "text/plain;charset=UTF-8"));
    assert.equal(response.status, 400);
  });

  it("leaves bodies over Next's 1 MB action limit to its own size-limit error without parsing them", async () => {
    const response = await proxy(actionRequest("x".repeat(1024 * 1024 + 1), "text/plain;charset=UTF-8"));
    assert.equal(isPassThrough(response), true);
  });

  it("passes multipart server-action bodies through without parsing them as JSON", async () => {
    const form = new FormData();
    form.append("0", '["$K1"]');
    const response = await proxy(
      new NextRequest("https://otterchat.example/", {
        method: "POST",
        headers: { "next-action": ACTION_ID },
        body: form,
      }),
    );
    assert.equal(isPassThrough(response), true);
  });

  it("leaves urlencoded action bodies to Next, which 404s them without decoding", async () => {
    const response = await proxy(actionRequest("a=b", "application/x-www-form-urlencoded"));
    assert.equal(isPassThrough(response), true);
  });
});

describe("proxy page-route methods", () => {
  it("passes GET and HEAD through", async () => {
    for (const method of ["GET", "HEAD"]) {
      const response = await proxy(new NextRequest("https://otterchat.example/", { method }));
      assert.equal(isPassThrough(response), true);
    }
  });

  it("redirects non-action POSTs with 303", async () => {
    const response = await proxy(
      new NextRequest("https://otterchat.example/index", { method: "POST", body: "malformed" }),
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
