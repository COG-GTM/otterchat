import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { describe, it } from "node:test";

// `next` has no package `exports` map, so Node's ESM loader needs the `.js` extension that the
// bundler adds for `proxy.ts`'s bare `next/server` import.
registerHooks({
  resolve: (specifier, context, nextResolve) =>
    nextResolve(specifier === "next/server" ? "next/server.js" : specifier, context),
});

const { NextRequest } = await import("next/server.js");
const { proxy } = await import("../proxy.ts");

const ACTION_ID = "407f972bb0acab7eaa88c7df1d785df54d7ca4e07b";

function post(headers: Record<string, string>, body?: BodyInit) {
  return new NextRequest("https://otterchat.test/", { method: "POST", headers, body });
}

function isPassThrough(response: Response) {
  return response.headers.get("x-middleware-next") === "1";
}

describe("proxy server-action requests", () => {
  it("rejects a multipart server action that references a missing typed-array part (OTTERCHAT-1E)", () => {
    const form = new FormData();
    form.set("0", '["$A1"]');
    const request = post({ "next-action": ACTION_ID }, form);

    assert.match(request.headers.get("content-type") ?? "", /^multipart\/form-data; boundary=/);
    const response = proxy(request);

    assert.equal(response.status, 400);
    assert.equal(isPassThrough(response), false);
  });

  it("rejects multipart server actions regardless of content-type casing", () => {
    const response = proxy(
      post({ "next-action": ACTION_ID, "content-type": "Multipart/Form-Data; boundary=x" }, "--x--"),
    );

    assert.equal(response.status, 400);
  });

  it("passes through JSON-encoded server actions sent by the app", () => {
    const response = proxy(
      post(
        { "next-action": ACTION_ID, "content-type": "text/plain;charset=UTF-8" },
        JSON.stringify([{ pendingUserMessage: "hi" }]),
      ),
    );

    assert.equal(isPassThrough(response), true);
  });

  it("passes through server actions with no content-type", () => {
    assert.equal(isPassThrough(proxy(post({ "next-action": ACTION_ID }))), true);
  });
});

describe("proxy non-action requests", () => {
  it("passes through GET and HEAD", () => {
    for (const method of ["GET", "HEAD"]) {
      const response = proxy(new NextRequest("https://otterchat.test/", { method }));
      assert.equal(isPassThrough(response), true);
    }
  });

  it("redirects plain POSTs (no Next-Action header) to GET with 303", () => {
    const form = new FormData();
    form.set("0", '["$A1"]');
    const response = proxy(post({}, form));

    assert.equal(response.status, 303);
    assert.equal(response.headers.get("location"), "https://otterchat.test/");
  });

  it("rejects other methods with 405", () => {
    const response = proxy(new NextRequest("https://otterchat.test/", { method: "PUT" }));

    assert.equal(response.status, 405);
    assert.equal(response.headers.get("allow"), "GET, HEAD, POST");
  });
});
