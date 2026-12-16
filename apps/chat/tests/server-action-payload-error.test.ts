import assert from "node:assert/strict";
import { createRequire, registerHooks } from "node:module";
import { describe, it } from "node:test";

import type { ErrorEvent } from "@sentry/nextjs";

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

  it("keeps errors Next raises on purpose (413 body limit, CSRF origin check) as errors", () => {
    const withNextErrorCode = (error: Error, code: string) =>
      Object.defineProperty(error, "__NEXT_ERROR_CODE", { value: code, enumerable: false });
    const bodyTooLarge = errorWithStack(
      withNextErrorCode(Object.assign(new Error("Body exceeded 1 MB limit."), { statusCode: 413 }), "E394"),
      [`Transform.transform [as _transform] (${NEXT_RUNTIME}:11:31842)`],
    );
    const originRejected = errorWithStack(
      withNextErrorCode(new Error("Invalid Server Actions request."), "E80"),
      [`tW (${NEXT_RUNTIME}:11:104210)`, `${NEXT_RUNTIME}:20:2213`],
    );
    assert.equal(isMalformedServerActionPayloadError(bodyTooLarge, "action"), false);
    assert.equal(isMalformedServerActionPayloadError(originRejected, "action"), false);
  });

  it("flags server references with malformed or unknown ids (Next E1442/E974)", () => {
    // Stacks captured from `next start` for `0=["$h1"]` with a crafted `1={"id":...}` part.
    const withNextErrorCode = (error: Error, code: string) =>
      Object.defineProperty(error, "__NEXT_ERROR_CODE", { value: code, enumerable: false });
    const badIdFormat = errorWithStack(
      withNextErrorCode(new Error('The Server Reference ID did not match the expected format. Received "x".'), "E1442"),
      [`j (${APP_CHUNK}:12:237)`, `Object.get (${APP_CHUNK}:13:2876)`, `e7 (${NEXT_RUNTIME}:11:84306)`],
    );
    const unknownId = errorWithStack(
      withNextErrorCode(new Error('Failed to find Server Action "0000000000000000000000000000000000000000ab".'), "E974"),
      [`i (${APP_CHUNK}:11:85023)`, `Object.get (${APP_CHUNK}:13:2951)`, `e7 (${NEXT_RUNTIME}:11:84306)`],
    );
    assert.equal(isMalformedServerActionPayloadError(badIdFormat, "action"), true);
    assert.equal(isMalformedServerActionPayloadError(unknownId, "action"), true);
  });

  it("flags server references to reserved module ids that React can't resolve", () => {
    const reservedId = errorWithStack(
      new Error(
        'Could not find the module "then" in the React Server Manifest. This is probably a bug in the React Server Components bundler.',
      ),
      [`e7 (${NEXT_RUNTIME}:11:84409)`, `tv (${NEXT_RUNTIME}:11:88029)`, `tx (${NEXT_RUNTIME}:11:94552)`],
    );
    assert.equal(isMalformedServerActionPayloadError(reservedId, "action"), true);
  });

  it("keeps unserializable action results (app bugs) as errors", () => {
    // Stacks captured from `next start` for actions returning a class instance and a function.
    const classInstance = errorWithStack(
      new Error(
        "Only plain objects, and a few built-ins, can be passed to Client Components from Server Components. Classes or null prototypes are not supported.",
      ),
      [`eH (${NEXT_RUNTIME}:11:75662)`, `eK (${NEXT_RUNTIME}:11:80734)`, `eQ (${NEXT_RUNTIME}:11:81477)`],
    );
    const fn = errorWithStack(
      new Error(
        'Functions cannot be passed directly to Client Components unless you explicitly expose it by marking it with "use server". Or maybe you meant to call this function rather than return it.',
      ),
      [`eH (${NEXT_RUNTIME}:11:76943)`, `eK (${NEXT_RUNTIME}:11:80734)`],
    );
    assert.equal(isMalformedServerActionPayloadError(classInstance, "action"), false);
    assert.equal(isMalformedServerActionPayloadError(fn, "action"), false);
  });

  it("still flags JSON decoder errors that quote 'Client Components' from the payload", () => {
    const quotedPayload = errorWithStack(
      new SyntaxError(`Unexpected token 'C', "Client Components" is not valid JSON`),
      ["JSON.parse (<anonymous>)", `tw (${NEXT_RUNTIME}:11:89033)`],
    );
    assert.equal(isMalformedServerActionPayloadError(quotedPayload, "action"), true);
  });

  it("ignores fake app frames quoted from a multiline payload in the message", () => {
    let quotedFrame: unknown;
    try {
      JSON.parse("[1,\n    at /.next/x");
    } catch (error) {
      quotedFrame = error;
    }
    assert.ok(quotedFrame instanceof SyntaxError);
    quotedFrame.stack = `${String(quotedFrame)}\n    at JSON.parse (<anonymous>)\n    at tw (${NEXT_RUNTIME}:11:89033)`;
    assert.equal(isMalformedServerActionPayloadError(quotedFrame, "action"), true);
  });

  it("does not match Next paths that only appear in the error message", () => {
    const error = errorWithStack(new Error(`failed to load ${NEXT_RUNTIME}`), [
      `n (${APP_CHUNK}:2:1282)`,
    ]);
    assert.equal(isMalformedServerActionPayloadError(error, "action"), false);
  });
});

// Node's ESM loader only sees part of @sentry/nextjs's CJS exports (withScope
// and flush are missing), so expose its full require() exports to instrumentation.ts.
const require = createRequire(import.meta.url);
const sentryExports: Record<string, unknown> = require("@sentry/nextjs");
const SENTRY_URL = "test:@sentry/nextjs";
(globalThis as { __sentryExports?: unknown }).__sentryExports = sentryExports;
registerHooks({
  resolve: (specifier, context, nextResolve) =>
    specifier === "@sentry/nextjs" ? { url: SENTRY_URL, shortCircuit: true } : nextResolve(specifier, context),
  load: (url, context, nextLoad) =>
    url === SENTRY_URL
      ? {
          format: "module",
          shortCircuit: true,
          source: Object.keys(sentryExports)
            .filter((name) => /^[A-Za-z_$][\w$]*$/.test(name) && name !== "default")
            .map((name) => `export const ${name} = globalThis.__sentryExports.${name};`)
            .join("\n"),
        }
      : nextLoad(url, context),
});

describe("instrumentation.ts onRequestError", async () => {
  const Sentry = await import("@sentry/nextjs");
  const { onRequestError } = await import("../instrumentation.ts");

  const events: ErrorEvent[] = [];
  Sentry.init({
    dsn: "https://public@o0.ingest.sentry.io/0",
    beforeSend(event) {
      events.push(event);
      return null;
    },
  });

  const request = { path: "/index", method: "POST", headers: {} };
  const actionContext = {
    routerKind: "App Router",
    routePath: "/",
    routeType: "action",
    renderSource: "react-server-components-payload",
    revalidateReason: undefined,
  } as const;

  async function capture(error: Error) {
    events.length = 0;
    onRequestError(error, request, actionContext);
    await Sentry.flush(2000);
    assert.equal(events.length, 1);
    return events[0];
  }

  it("captures malformed server action payloads as one grouped warning", async () => {
    const first = await capture(typedArrayPartMissing());
    const second = await capture(invalidForwardReference());
    assert.equal(first.level, "warning");
    assert.deepEqual(first.fingerprint, ["malformed-server-action-payload"]);
    assert.deepEqual(second.fingerprint, first.fingerprint);
  });

  it("still captures app errors as ungrouped errors", async () => {
    const event = await capture(thrownByAction());
    assert.equal(event.level, "error");
    assert.equal(event.fingerprint, undefined);
  });
});
