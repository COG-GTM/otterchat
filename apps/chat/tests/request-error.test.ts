import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import { isMalformedServerActionBody } from "../lib/request-error.ts";

describe("isMalformedServerActionBody", () => {
  it("matches the OTTERCHAT-1J error: React's reply decoder closing on a truncated server-action body", () => {
    assert.equal(isMalformedServerActionBody(new Error("Connection closed."), { routeType: "action" }), true);
  });

  it("keeps reporting the same message outside server actions (render/route/proxy)", () => {
    for (const routeType of ["render", "route", "proxy"]) {
      assert.equal(isMalformedServerActionBody(new Error("Connection closed."), { routeType }), false);
    }
  });

  it("keeps reporting real server-action errors", () => {
    for (const message of ["Sign in to continue.", "Invalid Server Actions request.", "Connection closed", ""]) {
      assert.equal(isMalformedServerActionBody(new Error(message), { routeType: "action" }), false);
    }
    assert.equal(
      isMalformedServerActionBody(new TypeError("Cannot read properties of null (reading 'length')"), {
        routeType: "action",
      }),
      false,
    );
  });

  it("ignores non-Error throwables, null and undefined", () => {
    for (const value of ["Connection closed.", { message: "Connection closed." }, null, undefined]) {
      assert.equal(isMalformedServerActionBody(value, { routeType: "action" }), false);
    }
  });
});

describe("instrumentation.ts onRequestError", () => {
  const source = readFileSync(new URL("../instrumentation.ts", import.meta.url), "utf8");

  it("skips malformed server-action bodies before forwarding to Sentry.captureRequestError", () => {
    assert.match(source, /import\s*\{\s*isMalformedServerActionBody\s*\}\s*from\s*["']\.\/lib\/request-error["']/);
    const skip = source.indexOf("if (isMalformedServerActionBody(error, context)) return;");
    const capture = source.indexOf("Sentry.captureRequestError(error, request, context);");
    assert.ok(skip !== -1 && capture !== -1 && skip < capture);
  });
});
