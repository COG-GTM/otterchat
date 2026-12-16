import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { describe, it } from "node:test";

// Next's bundler resolves the extensionless `next/server` import in proxy.ts; plain Node ESM needs `.js`.
registerHooks({
  resolve: (specifier, context, nextResolve) =>
    nextResolve(specifier === "next/server" ? "next/server.js" : specifier, context),
});

const { NextRequest } = await import("next/server.js");
const { proxy } = await import("../proxy.ts");

const ACTION_ID = "404bcb14a5345d83cc6b2be1833d6eac06f67458e1";

function request(method: string, headers: Record<string, string> = {}, body?: BodyInit) {
  return new NextRequest("https://otterchat.test/index", { method, headers, body });
}

function multipartActionBody(fields: Record<string, string>) {
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) form.append(key, value);
  return new Response(form);
}

describe("proxy server-action requests", () => {
  it("rejects a multipart action body with a typed-array ref to a string field (OTTERCHAT-23)", async () => {
    const res = multipartActionBody({ "0": '["$o1"]', "1": "abc" });
    const response = proxy(
      request(
        "POST",
        { "next-action": ACTION_ID, "content-type": res.headers.get("content-type")! },
        await res.arrayBuffer(),
      ),
    );
    assert.equal(response.status, 400);
    assert.equal(response.headers.get("x-middleware-next"), null);
  });

  it("rejects a multipart action body with a typed-array ref to a missing field", async () => {
    const res = multipartActionBody({ "0": '["$o1"]' });
    const response = proxy(
      request(
        "POST",
        { "next-action": ACTION_ID, "content-type": res.headers.get("content-type")! },
        await res.arrayBuffer(),
      ),
    );
    assert.equal(response.status, 400);
  });

  it("matches the multipart content type case-insensitively", () => {
    const response = proxy(
      request("POST", { "next-action": ACTION_ID, "content-type": "Multipart/Form-Data; boundary=x" }),
    );
    assert.equal(response.status, 400);
  });

  it("passes JSON (text/plain) action bodies through to the action handler", () => {
    const response = proxy(
      request(
        "POST",
        { "next-action": ACTION_ID, "content-type": "text/plain;charset=UTF-8" },
        '[{"events":[]}]',
      ),
    );
    assert.equal(response.headers.get("x-middleware-next"), "1");
  });

  it("passes action requests without a content type through", () => {
    const response = proxy(request("POST", { "next-action": ACTION_ID }));
    assert.equal(response.headers.get("x-middleware-next"), "1");
  });
});

describe("proxy non-action requests", () => {
  it("passes GET and HEAD through", () => {
    assert.equal(proxy(request("GET")).headers.get("x-middleware-next"), "1");
    assert.equal(proxy(request("HEAD")).headers.get("x-middleware-next"), "1");
  });

  it("turns plain POSTs (including no-JS multipart form posts) into a 303 GET redirect", () => {
    const response = proxy(request("POST", { "content-type": "multipart/form-data; boundary=x" }));
    assert.equal(response.status, 303);
    assert.equal(response.headers.get("location"), "https://otterchat.test/index");
  });

  it("rejects other methods with 405", () => {
    const response = proxy(request("PUT"));
    assert.equal(response.status, 405);
    assert.equal(response.headers.get("allow"), "GET, HEAD, POST");
  });
});
