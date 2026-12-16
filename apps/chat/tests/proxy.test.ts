import assert from "node:assert/strict";
import { register } from "node:module";
import { describe, it } from "node:test";
import { NextRequest } from "next/server.js";

// `next` has no package exports map, so Node's ESM resolver needs the `.js` suffix that
// proxy.ts (bundled by Next) leaves off.
register(
  `data:text/javascript,export function resolve(specifier, context, next) {
    return next(specifier === "next/server" ? "next/server.js" : specifier, context);
  }`,
);
const { proxy } = await import("../proxy.ts");

const APP_URL = "https://otterchat.cognitiongtm.app";

function request(path: string, init: { method?: string; headers?: Record<string, string> } = {}) {
  return new NextRequest(new URL(path, APP_URL), {
    method: init.method ?? "GET",
    headers: init.headers,
  });
}

function isPassThrough(response: Response) {
  return response.headers.get("x-middleware-next") === "1";
}

describe("proxy server-action origin check", () => {
  it("rejects a cross-origin server-action POST to /chat/[id] with 403 instead of letting Next 500", () => {
    const response = proxy(
      request("/chat/fc42ec9f-ecf8-40c2-9abd-3ac5635f26e7", {
        method: "POST",
        headers: {
          "next-action": "abc123",
          origin: "https://evil.example",
          host: "otterchat.cognitiongtm.app",
          "x-forwarded-host": "otterchat.cognitiongtm.app",
        },
      }),
    );
    assert.equal(response.status, 403);
    assert.equal(isPassThrough(response), false);
  });

  it("rejects a cross-origin server-action POST to /index (Python requests probe)", () => {
    const response = proxy(
      request("/index", {
        method: "POST",
        headers: { "next-action": "abc123", origin: "http://localhost:8000", host: "otterchat.cognitiongtm.app" },
      }),
    );
    assert.equal(response.status, 403);
  });

  it("compares against the first x-forwarded-host value before Host, like Next", () => {
    const headers = {
      "next-action": "abc123",
      origin: APP_URL,
      host: "internal.vercel.app",
      "x-forwarded-host": "otterchat.cognitiongtm.app, proxy.internal",
    };
    assert.equal(isPassThrough(proxy(request("/", { method: "POST", headers }))), true);

    const spoofed = { ...headers, "x-forwarded-host": "other.example" };
    assert.equal(proxy(request("/", { method: "POST", headers: spoofed })).status, 403);
  });

  it("rejects malformed and opaque (`null`) origins", () => {
    for (const origin of ["not a url", "null"]) {
      const response = proxy(
        request("/", {
          method: "POST",
          headers: { "next-action": "abc123", origin, host: "otterchat.cognitiongtm.app" },
        }),
      );
      assert.equal(response.status, 403, `origin ${origin}`);
    }
  });

  it("passes same-origin server-action POSTs through to Next", () => {
    const response = proxy(
      request("/chat/fc42ec9f-ecf8-40c2-9abd-3ac5635f26e7", {
        method: "POST",
        headers: { "next-action": "abc123", origin: APP_URL, host: "otterchat.cognitiongtm.app" },
      }),
    );
    assert.equal(isPassThrough(response), true);
  });

  it("passes server-action POSTs without an Origin header through, as Next does", () => {
    const response = proxy(
      request("/", { method: "POST", headers: { "next-action": "abc123", host: "otterchat.cognitiongtm.app" } }),
    );
    assert.equal(isPassThrough(response), true);
  });
});

describe("proxy non-action requests (unchanged)", () => {
  it("passes GET and HEAD through, even with a foreign Origin", () => {
    assert.equal(isPassThrough(proxy(request("/"))), true);
    assert.equal(isPassThrough(proxy(request("/", { method: "HEAD" }))), true);
    assert.equal(isPassThrough(proxy(request("/", { headers: { origin: "https://evil.example" } }))), true);
  });

  it("passes cross-origin GET and HEAD through even with a Next-Action header (Next only runs actions on POST)", () => {
    const headers = { "next-action": "abc123", origin: "https://evil.example", host: "otterchat.cognitiongtm.app" };
    assert.equal(isPassThrough(proxy(request("/", { headers }))), true);
    assert.equal(isPassThrough(proxy(request("/", { method: "HEAD", headers }))), true);
  });

  it("redirects non-action POSTs with 303", () => {
    const response = proxy(request("/chat/abc", { method: "POST" }));
    assert.equal(response.status, 303);
    assert.equal(response.headers.get("location"), `${APP_URL}/chat/abc`);
  });

  it("rejects other methods with 405", () => {
    const response = proxy(request("/", { method: "PUT" }));
    assert.equal(response.status, 405);
    assert.equal(response.headers.get("allow"), "GET, HEAD, POST");
  });
});
