import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { before, describe, it } from "node:test";

import * as Sentry from "@sentry/nextjs";

import { UnauthenticatedError } from "../lib/auth-errors.ts";

// App code imports siblings without the `.ts` extension (Next resolves them);
// let plain `node --test` resolve those the same way.
registerHooks({
  resolve(specifier, context, nextResolve) {
    try {
      return nextResolve(specifier, context);
    } catch (error) {
      if (specifier.startsWith(".") && !specifier.endsWith(".ts")) {
        return nextResolve(`${specifier}.ts`, context);
      }
      throw error;
    }
  },
});

// Under plain Node, @sentry/nextjs resolves to its CJS build and `flush` is
// only reachable through the default (module.exports) object.
const { flush } = (Sentry as unknown as { default: typeof Sentry }).default;

const request = { headers: {}, method: "POST", path: "/index" };
const context = { routePath: "/", routeType: "action", routerKind: "App Router" };

describe("UnauthenticatedError", () => {
  it("keeps the user-facing message and a stable name", () => {
    const error = new UnauthenticatedError();
    assert.ok(error instanceof Error);
    assert.equal(error.message, "Sign in to continue.");
    assert.equal(error.name, "UnauthenticatedError");
  });
});

describe("server actions throw UnauthenticatedError when there is no viewer", () => {
  for (const file of ["app/actions/chat.ts", "app/actions/anon.ts"]) {
    it(`${file} rejects missing viewers with UnauthenticatedError`, () => {
      const source = readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
      assert.match(
        source,
        /if \(!viewer\) \{\s*throw new UnauthenticatedError\(\);\s*\}/,
      );
      assert.doesNotMatch(source, /if \(!viewer\) \{\s*throw new Error\(/);
    });
  }
});

describe("getServerViewer", () => {
  it("reports auth lookup failures instead of hiding them as a missing viewer", () => {
    const source = readFileSync(new URL("../lib/session.ts", import.meta.url), "utf8");
    assert.match(source, /catch \(error\) \{[^}]*Sentry\.captureException\(error\);\s*return null;/);
  });
});

describe("instrumentation onRequestError", () => {
  const sent: unknown[] = [];
  let onRequestError: typeof Sentry.captureRequestError;

  before(async () => {
    Sentry.init({
      dsn: "https://public@o0.ingest.sentry.io/0",
      beforeSend(event, hint) {
        sent.push(hint.originalException);
        return null;
      },
    });
    ({ onRequestError } = await import("../instrumentation.ts"));
  });

  it("does not report an unauthenticated server action call (OTTERCHAT-V)", async () => {
    sent.length = 0;
    onRequestError(new UnauthenticatedError(), request, context);
    await flush(2000);
    assert.deepEqual(sent, []);
  });

  it("matches by name so a copy of the class from another bundle is also skipped", async () => {
    sent.length = 0;
    const foreign = new Error("Sign in to continue.");
    foreign.name = "UnauthenticatedError";
    onRequestError(foreign, request, context);
    await flush(2000);
    assert.deepEqual(sent, []);
  });

  it("still reports other request errors, including plain Errors with the same message", async () => {
    sent.length = 0;
    const real = new Error("Database persistence is not enabled.");
    const plain = new Error("Sign in to continue.");
    onRequestError(real, request, context);
    onRequestError(plain, request, context);
    onRequestError("not an error object", request, context);
    await flush(2000);
    // Event processing is async, so the send order is not guaranteed.
    assert.equal(sent.length, 3);
    for (const expected of [real, plain, "not an error object"]) {
      assert.ok(sent.includes(expected), `expected ${String(expected)} to be reported`);
    }
  });
});
