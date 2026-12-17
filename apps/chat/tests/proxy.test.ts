import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { describe, it } from "node:test";

// `next/server` has no package exports map, so plain Node ESM needs the `.js` extension that
// Next's bundler adds for proxy.ts.
registerHooks({
  resolve: (specifier, context, nextResolve) =>
    nextResolve(specifier === "next/server" ? "next/server.js" : specifier, context),
});

const { NextRequest } = await import("next/server");
const { proxy } = await import("../proxy.ts");

const CHAT_ID = "0b9f6a2e-1d7c-4a8e-9b1f-2c3d4e5f6a7b";

function run(path: string, init: { method?: string; headers?: Record<string, string>; body?: string } = {}) {
  return proxy(new NextRequest(new URL(path, "https://otterchat.test"), init));
}

function passesThrough(response: Response) {
  return response.headers.get("x-middleware-next") === "1";
}

const serverAction = (headers: Record<string, string> = {}) => ({
  method: "POST",
  headers: { "next-action": "x", ...headers },
  body: "x",
});

describe("proxy: literal dynamic-route placeholder paths (OTTERCHAT-36)", () => {
  it("returns 404 for a server-action POST with next-resume to /chat/%5Bid%5D (the Sentry request)", () => {
    const response = run("/chat/%5Bid%5D", serverAction({ "next-resume": "1" }));
    assert.equal(response.status, 404);
    assert.equal(passesThrough(response), false);
  });

  it("returns 404 for a server-action POST to an unencoded /chat/[id]", () => {
    const response = run("/chat/[id]", serverAction());
    assert.equal(response.status, 404);
    assert.equal(passesThrough(response), false);
  });

  it("returns 404 for a server-action POST to a lowercase-encoded /chat/%5bid%5d", () => {
    assert.equal(run("/chat/%5bid%5d", serverAction()).status, 404);
  });

  it("returns 404 for a server-action POST with x-next-resume-state-length to /chat/[id]", () => {
    assert.equal(run("/chat/[id]", serverAction({ "x-next-resume-state-length": "1" })).status, 404);
  });

  it("returns 404 for a GET of /chat/[id] without next-action", () => {
    const response = run("/chat/[id]");
    assert.equal(response.status, 404);
    assert.equal(passesThrough(response), false);
  });

  it("returns 404 for a plain POST to /chat/[id] without next-action instead of redirecting", () => {
    assert.equal(run("/chat/[id]", { method: "POST", body: "x" }).status, 404);
  });

  it("returns 404 for catch-all style placeholders like /chat/%5B...id%5D", () => {
    assert.equal(run("/chat/%5B...id%5D", serverAction()).status, 404);
  });
});

describe("proxy: legitimate page requests still pass through", () => {
  it("passes a GET of /chat/<uuid> through to the page", () => {
    assert.equal(passesThrough(run(`/chat/${CHAT_ID}`)), true);
  });

  it("passes a provisional /chat/new-<uuid> GET through to the page", () => {
    assert.equal(passesThrough(run(`/chat/new-${CHAT_ID}`)), true);
  });

  it("passes a real server-action POST to /chat/<uuid> through to the page", () => {
    assert.equal(passesThrough(run(`/chat/${CHAT_ID}`, serverAction())), true);
  });

  it("passes a server-action POST to / through to the page", () => {
    assert.equal(passesThrough(run("/", serverAction())), true);
  });

  it("does not reject resume headers on a real chat id (left to Next, which strips or honors them)", () => {
    assert.equal(passesThrough(run(`/chat/${CHAT_ID}`, serverAction({ "next-resume": "1" }))), true);
  });

  it("passes a chat id containing a bracket that is not a whole placeholder segment", () => {
    assert.equal(passesThrough(run("/chat/%5Bid")), true);
  });

  it("does not throw on a malformed percent-encoded segment", () => {
    assert.equal(passesThrough(run("/chat/%E0%A4%A")), true);
  });
});

describe("proxy: existing non-action POST handling is unchanged", () => {
  it("redirects a non-action POST to /chat/<uuid> with 303", () => {
    const response = run(`/chat/${CHAT_ID}`, { method: "POST", body: "x" });
    assert.equal(response.status, 303);
  });

  it("rejects PUT to /chat/<uuid> with 405", () => {
    const response = run(`/chat/${CHAT_ID}`, { method: "PUT", body: "x" });
    assert.equal(response.status, 405);
    assert.equal(response.headers.get("allow"), "GET, HEAD, POST");
  });
});
