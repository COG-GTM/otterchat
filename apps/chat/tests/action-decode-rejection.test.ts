import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import { skipActionDecodeRejections } from "../lib/action-decode-rejection.ts";

type RouteType = "render" | "route" | "action" | "proxy";

function reportedErrors(error: unknown, routeType: RouteType): unknown[] {
  const captured: unknown[] = [];
  const onRequestError = skipActionDecodeRejections((err) => {
    captured.push(err);
  });
  onRequestError(
    error,
    { path: "/", method: "POST", headers: {} },
    {
      routerKind: "App Router",
      routePath: "/",
      routeType,
      revalidateReason: undefined,
    },
  );
  return captured;
}

describe("onRequestError skips React server-action reply decoder rejections", () => {
  it('does not report "Cannot have cyclic thenables." from a crafted server-action POST (OTTERCHAT-3A)', () => {
    assert.deepEqual(
      reportedErrors(new Error("Cannot have cyclic thenables."), "action"),
      [],
    );
  });

  for (const message of [
    "Invalid forward reference.",
    "Referenced Blob is not a Blob.",
    "Connection closed.",
  ]) {
    it(`does not report the sibling decoder rejection "${message}" on an action route`, () => {
      assert.deepEqual(reportedErrors(new Error(message), "action"), []);
    });
  }

  for (const routeType of ["render", "route", "proxy"] as const) {
    it(`still reports "Cannot have cyclic thenables." when it happens on a ${routeType} route`, () => {
      const error = new Error("Cannot have cyclic thenables.");
      assert.deepEqual(reportedErrors(error, routeType), [error]);
    });
  }

  it("still reports ordinary app errors thrown from server actions", () => {
    const error = new Error("Chat not found.");
    assert.deepEqual(reportedErrors(error, "action"), [error]);
  });

  it("still reports action errors whose message only contains a decoder message", () => {
    const error = new Error("Upstream failed: Connection closed. Retrying");
    assert.deepEqual(reportedErrors(error, "action"), [error]);
  });

  it("still reports non-Error values thrown from server actions", () => {
    assert.deepEqual(reportedErrors("Cannot have cyclic thenables.", "action"), [
      "Cannot have cyclic thenables.",
    ]);
  });
});

describe("instrumentation.ts wires onRequestError through skipActionDecodeRejections", () => {
  it("wraps Sentry.captureRequestError instead of exporting it directly", () => {
    const source = readFileSync(
      new URL("../instrumentation.ts", import.meta.url),
      "utf8",
    );
    assert.match(
      source,
      /export\s+const\s+onRequestError\s*=\s*skipActionDecodeRejections\(\s*Sentry\.captureRequestError\s*,?\s*\)/,
    );
  });
});
