import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { beforeEach, describe, it } from "node:test";

const captured: unknown[] = [];
(globalThis as { __capturedRequestErrors?: unknown[] }).__capturedRequestErrors = captured;

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "@sentry/nextjs") return { url: "stub:sentry-nextjs", shortCircuit: true };
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url === "stub:sentry-nextjs") {
      return {
        format: "module",
        shortCircuit: true,
        source: "export const captureRequestError = (error) => globalThis.__capturedRequestErrors.push(error);",
      };
    }
    return nextLoad(url, context);
  },
});

const { onRequestError } = await import("../instrumentation.ts");

const request = { path: "/", method: "POST", headers: { "next-action": "abc" } };
const context = (routeType: "render" | "route" | "action" | "proxy") => ({
  routerKind: "App Router" as const,
  routePath: "/",
  routeType,
  renderSource: undefined,
  revalidateReason: undefined,
});

describe("onRequestError", () => {
  beforeEach(() => {
    captured.length = 0;
  });

  it("skips the OTTERCHAT-1J error: React's reply decoder closing on a truncated server-action body", async () => {
    await onRequestError(new Error("Connection closed."), request, context("action"));
    assert.deepEqual(captured, []);
  });

  it("reports the same message outside server actions (render/route/proxy)", async () => {
    for (const routeType of ["render", "route", "proxy"] as const) {
      await onRequestError(new Error("Connection closed."), request, context(routeType));
    }
    assert.equal(captured.length, 3);
  });

  it("reports real server-action errors", async () => {
    const errors = [
      new Error("Sign in to continue."),
      new Error("Invalid Server Actions request."),
      new Error("Connection closed"),
      new TypeError("Cannot read properties of null (reading 'length')"),
    ];
    for (const error of errors) await onRequestError(error, request, context("action"));
    assert.deepEqual(captured, errors);
  });

  it("reports non-Error throwables, null and undefined", async () => {
    const values = ["Connection closed.", { message: "Connection closed." }, null, undefined];
    for (const value of values) await onRequestError(value, request, context("action"));
    assert.deepEqual(captured, values);
  });
});
