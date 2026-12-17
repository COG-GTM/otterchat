import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { describe, it } from "node:test";

import { NextRequest } from "next/server.js";

// next has no `exports` map, so Node's ESM resolver needs the `.js` that Next's bundler adds for proxy.ts.
registerHooks({
  resolve: (specifier, context, next) => next(specifier === "next/server" ? "next/server.js" : specifier, context),
});
const { proxy } = await import("../proxy.ts");

const VALID_ACTION_ID = "7f8a2c4e9b1d3f5a6c8e0b2d4f6a8c0e2b4d6f8a1c";

function post(path: string, nextAction?: string) {
  const headers = new Headers({ "content-type": "text/plain;charset=UTF-8" });
  if (nextAction !== undefined) headers.set("next-action", nextAction);
  return proxy(new NextRequest(`https://otterchat.example${path}`, { method: "POST", headers, body: "[]" }));
}

function passesThrough(res: Response) {
  return res.headers.get("x-middleware-next") === "1";
}

describe("proxy server-action gating", () => {
  it("redirects the OTTERCHAT-3B probe (`Next-Action: null` on /index) instead of reaching the action handler", () => {
    const res = post("/index", "null");
    assert.equal(passesThrough(res), false);
    assert.equal(res.status, 303);
    assert.equal(res.headers.get("location"), "https://otterchat.example/index");
  });

  for (const bad of ["", "undefined", "x", "0".repeat(41), "0".repeat(43), "g".repeat(42), `${"0".repeat(41)} `]) {
    it(`treats malformed Next-Action ${JSON.stringify(bad)} as a non-action POST`, () => {
      const res = post("/", bad);
      assert.equal(passesThrough(res), false);
      assert.equal(res.status, 303);
    });
  }

  it("passes well-formed server-action POSTs through to Next", () => {
    assert.equal(passesThrough(post("/", VALID_ACTION_ID)), true);
    assert.equal(passesThrough(post("/chat/abc", VALID_ACTION_ID.toUpperCase())), true);
  });

  it("still redirects plain POSTs without a Next-Action header", () => {
    assert.equal(post("/").status, 303);
  });

  it("still lets GET/HEAD through and rejects other methods with 405", () => {
    for (const method of ["GET", "HEAD"]) {
      assert.equal(passesThrough(proxy(new NextRequest("https://otterchat.example/", { method }))), true);
    }
    const res = proxy(new NextRequest("https://otterchat.example/", { method: "PUT" }));
    assert.equal(res.status, 405);
    assert.equal(res.headers.get("allow"), "GET, HEAD, POST");
  });
});
