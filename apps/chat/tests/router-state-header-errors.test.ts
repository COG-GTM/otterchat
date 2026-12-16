import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { describe, it, mock } from "node:test";

const captureRequestError = mock.fn();
mock.module("@sentry/nextjs", { namedExports: { captureRequestError } });

const { onRequestError } = await import("../instrumentation.ts");

const { parseAndValidateFlightRouterState } = createRequire(import.meta.url)(
  "next/dist/server/app-render/parse-and-validate-flight-router-state.js",
) as { parseAndValidateFlightRouterState: (header: string | string[]) => unknown };

function nextRouterStateError(header: string | string[]): unknown {
  try {
    parseAndValidateFlightRouterState(header);
  } catch (error) {
    return error;
  }
  assert.fail("Next accepted the router state header");
}

const request = { path: "/chat/123", method: "POST", headers: {} };
const context = {
  routerKind: "App Router",
  routePath: "/(chat)/chat/[id]",
  routeType: "render",
  renderSource: "react-server-components",
  revalidateReason: undefined,
} as const;

function reportCount(error: unknown): number {
  captureRequestError.mock.resetCalls();
  onRequestError(error, request, context);
  return captureRequestError.mock.callCount();
}

describe("instrumentation.ts onRequestError", () => {
  it("does not report the malformed Next-Router-State-Tree header error (OTTERCHAT-X)", () => {
    assert.equal(reportCount(nextRouterStateError("not-json")), 0);
  });

  it("does not report Next's oversized and duplicate router state header errors", () => {
    assert.equal(reportCount(nextRouterStateError("x".repeat(40_001))), 0);
    assert.equal(reportCount(nextRouterStateError(["a", "b"])), 0);
  });

  it("forwards app errors to Sentry.captureRequestError with the original arguments", () => {
    const error = new Error("Chat not found.");
    assert.equal(reportCount(error), 1);
    assert.deepEqual(captureRequestError.mock.calls[0].arguments, [error, request, context]);
  });

  it("forwards look-alike messages and non-Error values", () => {
    assert.equal(reportCount(new Error("Failed: The router state header was sent but could not be parsed.")), 1);
    assert.equal(reportCount("The router state header was too large."), 1);
    assert.equal(reportCount(undefined), 1);
  });
});
