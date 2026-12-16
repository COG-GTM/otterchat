import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import { isMalformedServerActionPayloadError } from "../lib/server-action-payload-error.ts";

const NEXT_RUNTIME =
  "/var/task/node_modules/.pnpm/next@16.3.0/node_modules/next/dist/compiled/next-server/app-page-turbo.runtime.prod.js";
const APP_CHUNK = "/var/task/apps/chat/.next/server/chunks/ssr/_1e1g7n-._.js";

function errorWithStack(error: Error, frames: readonly string[]): Error {
  error.stack = [`${error.name}: ${error.message}`, ...frames.map((frame) => `    at ${frame}`)].join("\n");
  return error;
}

// Stacks captured from `next start` (Next 16.3.0) for the payloads that hit production.
const typedArrayPartMissing = () =>
  errorWithStack(new TypeError("Cannot read properties of null (reading 'arrayBuffer')"), [
    `tj (${NEXT_RUNTIME}:11:96024)`,
    `${NEXT_RUNTIME}:11:90734`,
    `e (${NEXT_RUNTIME}:11:91615)`,
    `tw (${NEXT_RUNTIME}:11:92113)`,
    `tL (${NEXT_RUNTIME}:11:98742)`,
    `e.exports.emit (node:events:514:28)`,
    `e.exports.q [as _cb] (${NEXT_RUNTIME}:1:13233)`,
  ]);

const emptyBody = () =>
  errorWithStack(new SyntaxError("Unexpected end of JSON input"), [
    "JSON.parse (<anonymous>)",
    `tw (${NEXT_RUNTIME}:11:89033)`,
    `tl.value [as then] (${NEXT_RUNTIME}:11:85785)`,
    "process.processTicksAndRejections (node:internal/process/task_queues:104:5)",
  ]);

const invalidForwardReference = () =>
  errorWithStack(new Error("Invalid forward reference."), [
    `tx (${NEXT_RUNTIME}:11:94912)`,
    `e (${NEXT_RUNTIME}:11:91615)`,
    `tL (${NEXT_RUNTIME}:11:98742)`,
  ]);

const thrownByAction = () =>
  errorWithStack(new Error("Sign in to continue."), [
    `n (${APP_CHUNK}:2:1282)`,
    "process.processTicksAndRejections (node:internal/process/task_queues:104:5)",
    `async rH (${NEXT_RUNTIME}:104:2331)`,
    `async l (/var/task/apps/chat/.next/server/chunks/ssr/01lp_next_dist_08jx-ri._.js:2:10953)`,
  ]);

const nextApiMisusedByAction = () =>
  errorWithStack(new TypeError("Cannot read properties of null (reading 'arrayBuffer')"), [
    `tj (${NEXT_RUNTIME}:11:96024)`,
    `async saveChatSnapshotAction (${APP_CHUNK}:4:120)`,
  ]);

describe("isMalformedServerActionPayloadError", () => {
  it("flags the OTTERCHAT-1Z crash: a typed-array reference to a missing multipart part", () => {
    assert.equal(isMalformedServerActionPayloadError(typedArrayPartMissing(), "action"), true);
  });

  it("flags an action POST with an empty body (OTTERCHAT-16)", () => {
    assert.equal(isMalformedServerActionPayloadError(emptyBody(), "action"), true);
  });

  it("flags other Flight reply decoder failures (OTTERCHAT-1P)", () => {
    assert.equal(isMalformedServerActionPayloadError(invalidForwardReference(), "action"), true);
  });

  it("keeps errors thrown by the app's own action code", () => {
    assert.equal(isMalformedServerActionPayloadError(thrownByAction(), "action"), false);
  });

  it("keeps Next runtime errors whose stack passes through app code", () => {
    assert.equal(isMalformedServerActionPayloadError(nextApiMisusedByAction(), "action"), false);
  });

  it("only applies to server action requests", () => {
    for (const routeType of ["render", "route", "proxy", "middleware"]) {
      assert.equal(isMalformedServerActionPayloadError(typedArrayPartMissing(), routeType), false);
    }
  });

  it("ignores non-Error values and errors without a stack", () => {
    assert.equal(isMalformedServerActionPayloadError(null, "action"), false);
    assert.equal(isMalformedServerActionPayloadError("Connection closed.", "action"), false);
    const stackless = new Error("Connection closed.");
    stackless.stack = undefined;
    assert.equal(isMalformedServerActionPayloadError(stackless, "action"), false);
  });

  it("keeps Next's body size limit rejection as an error", () => {
    const bodyTooLarge = errorWithStack(
      Object.assign(new Error("Body exceeded 1 MB limit."), { statusCode: 413 }),
      [`Transform.transform [as _transform] (${NEXT_RUNTIME}:11:31842)`],
    );
    assert.equal(isMalformedServerActionPayloadError(bodyTooLarge, "action"), false);
  });

  it("does not match Next paths that only appear in the error message", () => {
    const error = errorWithStack(new Error(`failed to load ${NEXT_RUNTIME}`), [
      `n (${APP_CHUNK}:2:1282)`,
    ]);
    assert.equal(isMalformedServerActionPayloadError(error, "action"), false);
  });
});

describe("instrumentation.ts onRequestError", () => {
  const source = readFileSync(new URL("../instrumentation.ts", import.meta.url), "utf8");

  it("downgrades malformed server action payloads to one grouped Sentry warning", () => {
    assert.match(source, /isMalformedServerActionPayloadError\(error, context\.routeType\)/);
    assert.match(source, /scope\.setLevel\("warning"\)/);
    assert.match(source, /scope\.setFingerprint\(\["malformed-server-action-payload"\]\)/);
  });

  it("still reports every other request error through Sentry.captureRequestError", () => {
    assert.match(source, /if \(!isMalformedServerActionPayloadError[\s\S]*?Sentry\.captureRequestError\(error, request, context\);\s*return;/);
  });
});
