import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import { isRouterStateHeaderError } from "../lib/router-state-header-errors.ts";

describe("isRouterStateHeaderError", () => {
  it("matches the error Next throws for a malformed Next-Router-State-Tree header (OTTERCHAT-X)", () => {
    assert.equal(
      isRouterStateHeaderError(new Error("The router state header was sent but could not be parsed.")),
      true,
    );
  });

  it("matches Next's oversized and duplicate router state header errors", () => {
    assert.equal(isRouterStateHeaderError(new Error("The router state header was too large.")), true);
    assert.equal(
      isRouterStateHeaderError(
        new Error("Multiple router state headers were sent. This is not allowed."),
      ),
      true,
    );
  });

  it("does not match app errors, look-alike messages, or non-Error values", () => {
    assert.equal(isRouterStateHeaderError(new Error("Chat not found.")), false);
    assert.equal(
      isRouterStateHeaderError(new Error("Failed: The router state header was sent but could not be parsed.")),
      false,
    );
    assert.equal(isRouterStateHeaderError("The router state header was too large."), false);
    assert.equal(isRouterStateHeaderError(undefined), false);
    assert.equal(isRouterStateHeaderError(null), false);
  });
});

describe("instrumentation.ts onRequestError", () => {
  const source = readFileSync(new URL("../instrumentation.ts", import.meta.url), "utf8");

  it("skips router state header errors before forwarding to Sentry.captureRequestError", () => {
    assert.match(
      source,
      /import\s*\{\s*isRouterStateHeaderError\s*\}\s*from\s*["'](?:\.\/|@\/)lib\/router-state-header-errors["']/,
    );
    const guard = source.indexOf("if (isRouterStateHeaderError(error)) return;");
    const capture = source.indexOf("Sentry.captureRequestError(error, request, context)");
    assert.ok(guard !== -1, "onRequestError must return early for router state header errors");
    assert.ok(capture > guard, "onRequestError must still forward other errors to Sentry");
  });
});
