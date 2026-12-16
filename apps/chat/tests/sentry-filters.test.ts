import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ErrorEvent } from "@sentry/nextjs";

import { isMalformedActionPayloadEvent } from "../lib/sentry-filters.ts";

function errorEvent(value: string | undefined, routeType: string | undefined): ErrorEvent {
  return {
    type: undefined,
    exception: { values: [{ type: "Error", value }] },
    contexts: routeType ? { nextjs: { route_type: routeType, router_path: "/" } } : {},
  };
}

describe("isMalformedActionPayloadEvent", () => {
  it("drops the OTTERCHAT-1P event: 'Invalid forward reference.' from a server action", () => {
    assert.equal(isMalformedActionPayloadEvent(errorEvent("Invalid forward reference.", "action")), true);
  });

  it("keeps other server-action errors", () => {
    assert.equal(isMalformedActionPayloadEvent(errorEvent("Sign in to continue.", "action")), false);
    assert.equal(isMalformedActionPayloadEvent(errorEvent("Connection closed.", "action")), false);
  });

  it("keeps the same message outside server actions", () => {
    assert.equal(isMalformedActionPayloadEvent(errorEvent("Invalid forward reference.", "render")), false);
    assert.equal(isMalformedActionPayloadEvent(errorEvent("Invalid forward reference.", undefined)), false);
  });

  it("only matches the exact message", () => {
    assert.equal(
      isMalformedActionPayloadEvent(errorEvent("Invalid forward reference. in my code", "action")),
      false,
    );
  });

  it("keeps events with no exception or no message", () => {
    assert.equal(isMalformedActionPayloadEvent(errorEvent(undefined, "action")), false);
    assert.equal(
      isMalformedActionPayloadEvent({ type: undefined, contexts: { nextjs: { route_type: "action" } } }),
      false,
    );
  });
});
