import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import { MALFORMED_ACTION_PAYLOAD_ERRORS } from "../lib/sentry-ignored-errors.ts";

const isIgnored = (message: string) =>
  MALFORMED_ACTION_PAYLOAD_ERRORS.some((pattern) => pattern.test(message));

describe("MALFORMED_ACTION_PAYLOAD_ERRORS", () => {
  it("ignores the OTTERCHAT-1Q crafted `$B` server action payload error", () => {
    assert.equal(isIgnored("Referenced Blob is not a Blob."), true);
    assert.equal(isIgnored("Error: Referenced Blob is not a Blob."), true);
  });

  it("ignores the other React reply-decoder rejections seen in the same burst", () => {
    for (const message of [
      "Error: Invalid forward reference.",
      "Error: Invalid reference.",
      "Error: Invalid Map initializer.",
      "Error: Invalid Set initializer.",
      "Error: Invalid Iterator initializer.",
      "Error: Invalid data for bytes stream.",
    ]) {
      assert.equal(isIgnored(message), true, message);
    }
  });

  it("keeps reporting app errors and legitimate aborted uploads", () => {
    for (const message of [
      "Error: Sign in to continue.",
      "Error: Chat not found.",
      "TypeError: a.trim is not a function",
      "Error: Connection closed.",
      "",
    ]) {
      assert.equal(isIgnored(message), false, message);
    }
  });

  it("only matches the exact message, not text that merely contains it", () => {
    assert.equal(isIgnored("Error: Referenced Blob is not a Blob. Extra"), false);
    assert.equal(isIgnored("Upstream said: Invalid reference."), false);
    assert.equal(isIgnored("Referenced Blob is not a BlobX"), false);
  });
});

describe("server Sentry init files ignore malformed action payload errors", () => {
  for (const file of ["sentry.server.config.ts", "sentry.edge.config.ts"]) {
    it(`${file} passes MALFORMED_ACTION_PAYLOAD_ERRORS to ignoreErrors`, () => {
      const source = readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
      assert.match(
        source,
        /import\s*\{\s*MALFORMED_ACTION_PAYLOAD_ERRORS\s*\}\s*from\s*["'](?:\.\/|@\/)lib\/sentry-ignored-errors["']/,
      );
      assert.match(source, /ignoreErrors:\s*MALFORMED_ACTION_PAYLOAD_ERRORS/);
    });
  }
});
