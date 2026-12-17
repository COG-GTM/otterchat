import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import type { ErrorEvent } from "@sentry/nextjs";

import { isServerActionDecodeRejection } from "../lib/sentry-server-action-noise.ts";

function requestErrorEvent({
  type = "Error",
  value = "Cannot have cyclic thenables.",
  mechanism = "auto.function.nextjs.on_request_error",
  routeType = "action",
}: {
  type?: string;
  value?: string;
  mechanism?: string;
  routeType?: string;
} = {}): ErrorEvent {
  return {
    type: undefined,
    exception: { values: [{ type, value, mechanism: { type: mechanism, handled: false } }] },
    contexts: { nextjs: { request_path: "/index", route_type: routeType, router_path: "/" } },
  };
}

describe("isServerActionDecodeRejection", () => {
  it("drops the OTTERCHAT-3A event (cyclic thenables in a POST / server action body)", () => {
    assert.equal(isServerActionDecodeRejection(requestErrorEvent()), true);
  });

  it("drops other Flight reply decoder rejections seen from the same scanner", () => {
    for (const value of ["Invalid forward reference.", "Already initialized Map."]) {
      assert.equal(isServerActionDecodeRejection(requestErrorEvent({ value })), true, value);
    }
  });

  it("keeps errors thrown by app code inside server actions", () => {
    assert.equal(isServerActionDecodeRejection(requestErrorEvent({ value: "Sign in to continue." })), false);
    assert.equal(isServerActionDecodeRejection(requestErrorEvent({ value: "Chat not found." })), false);
  });

  it("keeps generic TypeErrors and ambiguous messages like Connection closed.", () => {
    assert.equal(
      isServerActionDecodeRejection(
        requestErrorEvent({ type: "TypeError", value: "Cannot read properties of null (reading 'length')" }),
      ),
      false,
    );
    assert.equal(isServerActionDecodeRejection(requestErrorEvent({ value: "Connection closed." })), false);
  });

  it("keeps Invalid reference., which React's client Flight decoder also throws while rendering", () => {
    assert.equal(isServerActionDecodeRejection(requestErrorEvent({ value: "Invalid reference." })), false);
  });

  it("keeps decoder-looking messages outside server action requests", () => {
    assert.equal(isServerActionDecodeRejection(requestErrorEvent({ routeType: "render" })), false);
    assert.equal(isServerActionDecodeRejection(requestErrorEvent({ mechanism: "generic" })), false);
  });

  it("keeps events without exception or Next.js context", () => {
    assert.equal(isServerActionDecodeRejection({ type: undefined }), false);
    assert.equal(isServerActionDecodeRejection({ type: undefined, exception: { values: [] } }), false);
  });
});

describe("Sentry server and edge configs drop Flight decoder rejections", () => {
  for (const file of ["sentry.server.config.ts", "sentry.edge.config.ts"]) {
    it(`${file} filters isServerActionDecodeRejection events in beforeSend`, () => {
      const source = readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
      assert.match(source, /beforeSend:\s*\(event\)\s*=>\s*\(isServerActionDecodeRejection\(event\)\s*\?\s*null\s*:\s*event\)/);
    });
  }
});
