import assert from "node:assert/strict";
import { describe, it, mock } from "node:test";

const captureRequestError = mock.fn();
mock.module("@sentry/nextjs", { namedExports: { captureRequestError } });

const { onRequestError } = await import("../instrumentation.ts");

const request = { path: "/chat/123", method: "POST", headers: {} };
const context = {
  routerKind: "App Router",
  routePath: "/(chat)/chat/[id]",
  routeType: "render",
  renderSource: "react-server-components",
  revalidateReason: undefined,
} as const;

function reported(error: unknown): boolean {
  captureRequestError.mock.resetCalls();
  onRequestError(error, request, context);
  return captureRequestError.mock.callCount() === 1;
}

describe("instrumentation.ts onRequestError", () => {
  it("does not report the malformed Next-Router-State-Tree header error (OTTERCHAT-X)", () => {
    assert.equal(reported(new Error("The router state header was sent but could not be parsed.")), false);
  });

  it("does not report Next's oversized and duplicate router state header errors", () => {
    assert.equal(reported(new Error("The router state header was too large.")), false);
    assert.equal(reported(new Error("Multiple router state headers were sent. This is not allowed.")), false);
  });

  it("forwards app errors to Sentry.captureRequestError with the original arguments", () => {
    const error = new Error("Chat not found.");
    assert.equal(reported(error), true);
    assert.deepEqual(captureRequestError.mock.calls[0].arguments, [error, request, context]);
  });

  it("forwards look-alike messages and non-Error values", () => {
    assert.equal(reported(new Error("Failed: The router state header was sent but could not be parsed.")), true);
    assert.equal(reported("The router state header was too large."), true);
    assert.equal(reported(undefined), true);
  });
});
