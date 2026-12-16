import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { describe, it } from "node:test";

// proxy.ts imports "next/server", which Next's bundler resolves but plain Node ESM needs as "next/server.js".
registerHooks({
  resolve: (specifier, context, nextResolve) =>
    nextResolve(specifier === "next/server" ? "next/server.js" : specifier, context),
});

const { NextRequest } = await import("next/server");
const { unstable_doesMiddlewareMatch } = await import("next/experimental/testing/server.js");
const { config, proxy } = await import("../proxy.ts");

const CHAT_URL = "http://localhost:3000/chat/3f2b6c1e-8a4d-4f0e-9c7a-1b2d3e4f5a6b";

const validStateTree = encodeURIComponent(
  JSON.stringify([
    "",
    {
      children: [
        "chat",
        { children: [["id", "3f2b6c1e-8a4d-4f0e-9c7a-1b2d3e4f5a6b", "d", null], { children: ["__PAGE__", {}] }] },
      ],
    },
    null,
    "refetch",
  ]),
);

function request(headers: Record<string, string>, method = "GET", url = CHAT_URL) {
  return new NextRequest(url, { method, headers });
}

function passesThrough(response: Response) {
  return response.status === 200 && response.headers.get("x-middleware-next") === "1";
}

describe("next.config keeps RSC headers visible to proxy.ts", () => {
  it("sets skipProxyUrlNormalize, without which Next strips Next-Router-State-Tree before proxy runs", () => {
    const source = readFileSync(new URL("../next.config.ts", import.meta.url), "utf8");
    assert.match(source, /^\s*skipProxyUrlNormalize:\s*true,/m);
  });
});

describe("proxy rejects malformed Next-Router-State-Tree headers with 400 instead of a 500 render (OTTERCHAT-X)", () => {
  it("runs on /chat/<id>", () => {
    assert.equal(unstable_doesMiddlewareMatch({ config, url: "/chat/3f2b6c1e-8a4d-4f0e-9c7a-1b2d3e4f5a6b" }), true);
  });

  it("returns 400 for an RSC GET to /chat/<id> whose router state tree is not JSON", () => {
    const response = proxy(request({ rsc: "1", "next-router-state-tree": "not-a-router-state" }));
    assert.equal(response.status, 400);
  });

  it("returns 400 when the router state tree has broken URI encoding", () => {
    const response = proxy(request({ rsc: "1", "next-router-state-tree": "%E0%A4%A" }));
    assert.equal(response.status, 400);
  });

  it("returns 400 when the router state tree is JSON but not a router state shape", () => {
    for (const value of [{ children: [] }, ["", "not-an-object"], [], "string", null]) {
      const response = proxy(request({ rsc: "1", "next-router-state-tree": encodeURIComponent(JSON.stringify(value)) }));
      assert.equal(response.status, 400, `expected 400 for ${JSON.stringify(value)}`);
    }
  });

  it("returns 400 when the router state tree exceeds Next's 40000 character limit, even if well-formed", () => {
    const oversized = encodeURIComponent(JSON.stringify(["a".repeat(40_000), {}]));
    const response = proxy(request({ rsc: "1", "next-router-state-tree": oversized }));
    assert.equal(response.status, 400);
  });

  it("returns 400 for HEAD and server action requests with a malformed router state tree", () => {
    assert.equal(proxy(request({ rsc: "1", "next-router-state-tree": "{" }, "HEAD")).status, 400);
    const action = request({ rsc: "1", "next-action": "abc123", "next-router-state-tree": "{" }, "POST");
    assert.equal(proxy(action).status, 400);
  });

  it("passes RSC requests with a valid router state tree through to the renderer", () => {
    assert.ok(passesThrough(proxy(request({ rsc: "1", "next-router-state-tree": validStateTree }))));
    const action = request({ rsc: "1", "next-action": "abc123", "next-router-state-tree": validStateTree }, "POST");
    assert.ok(passesThrough(proxy(action)));
  });

  it("passes RSC requests without a router state tree header through", () => {
    assert.ok(passesThrough(proxy(request({ rsc: "1" }))));
  });

  it("returns 400 for RSC prefetches with a malformed router state tree", () => {
    const prefetch = request({ rsc: "1", "next-router-prefetch": "1", "next-router-state-tree": "not-a-router-state" });
    assert.equal(proxy(prefetch).status, 400);
  });

  it("ignores the router state tree on non-RSC requests, like the renderer does", () => {
    assert.ok(passesThrough(proxy(request({ "next-router-state-tree": "not-a-router-state" }))));
    assert.ok(passesThrough(proxy(request({ rsc: "0", "next-router-state-tree": "not-a-router-state" }))));
  });
});

describe("proxy keeps existing method handling", () => {
  it("passes plain GET and HEAD page requests through", () => {
    assert.ok(passesThrough(proxy(request({}))));
    assert.ok(passesThrough(proxy(request({}, "HEAD"))));
  });

  it("turns POSTs without Next-Action into a 303 back to the same URL, even with a malformed router state tree", () => {
    const malformed: Record<string, string> = { rsc: "1", "next-router-state-tree": "not-a-router-state" };
    for (const headers of [{}, malformed]) {
      const response = proxy(request(headers, "POST"));
      assert.equal(response.status, 303);
      assert.equal(response.headers.get("location"), CHAT_URL);
    }
  });

  it("drops the internal _rsc cache key from the 303 target but keeps other query params", () => {
    const response = proxy(request({}, "POST", `${CHAT_URL}?_rsc=abc123&ref=share`));
    assert.equal(response.status, 303);
    assert.equal(response.headers.get("location"), `${CHAT_URL}?ref=share`);
  });

  it("rejects other methods with 405 and an Allow header", () => {
    for (const method of ["PUT", "DELETE", "PATCH"]) {
      const response = proxy(request({}, method));
      assert.equal(response.status, 405);
      assert.equal(response.headers.get("allow"), "GET, HEAD, POST");
    }
  });
});
