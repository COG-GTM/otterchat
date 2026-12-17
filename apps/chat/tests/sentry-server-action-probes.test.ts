import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import type { ErrorEvent, StackFrame } from "@sentry/nextjs";

import {
  dropServerActionProbeEvents,
  isServerActionProbeEvent,
} from "../lib/sentry-server-action-probes.ts";

const NEXT_RUNTIME =
  "/var/task/node_modules/.pnpm/next@16.3.0/node_modules/next/dist/compiled/next-server/app-page-turbo.runtime.prod.js";
const FRAMEWORK_FRAMES: StackFrame[] = [
  { filename: "/var/task/apps/chat/___next_launcher.cjs", function: "handler", in_app: true },
  { filename: NEXT_RUNTIME, function: "rH" },
  { filename: "node:internal/process/task_queues", function: "process.processTicksAndRejections" },
];
const APP_ACTION_FRAMES: StackFrame[] = [
  ...FRAMEWORK_FRAMES,
  { filename: "app:///app/actions/anon.ts", function: "claimAnonChatAction", in_app: true },
];

function onRequestErrorEvent({
  type = "Error",
  value,
  routeType = "action",
  frames = FRAMEWORK_FRAMES,
}: {
  type?: string;
  value: string;
  routeType?: string | null;
  frames?: StackFrame[];
}): ErrorEvent {
  return {
    type: undefined,
    exception: {
      values: [
        {
          type,
          value,
          mechanism: { type: "auto.function.nextjs.on_request_error", handled: false },
          stacktrace: { frames },
        },
      ],
    },
    contexts: routeType
      ? { nextjs: { request_path: "/index", route_type: routeType, router_kind: "App Router", router_path: "/" } }
      : {},
  };
}

const OTTERCHAT_F_MESSAGE =
  'Failed to find Server Action "000000000000000000000000000000000000000000". This request might be from an older or newer deployment.\nRead more: https://nextjs.org/docs/messages/failed-to-find-server-action';

describe("dropServerActionProbeEvents drops forged server-action requests rejected by Next/React", () => {
  it("drops OTTERCHAT-F: Failed to find Server Action with the all-zero action ID on POST /index", () => {
    const event = onRequestErrorEvent({ value: OTTERCHAT_F_MESSAGE });
    assert.equal(isServerActionProbeEvent(event), true);
    assert.equal(dropServerActionProbeEvents(event), null);
  });

  it("drops the ID-less 'Failed to find Server Action.' variant (OTTERCHAT-4)", () => {
    const event = onRequestErrorEvent({
      value:
        "Failed to find Server Action. This request might be from an older or newer deployment.\nRead more: https://nextjs.org/docs/messages/failed-to-find-server-action",
    });
    assert.equal(dropServerActionProbeEvents(event), null);
  });

  const decoderRejections: Array<[issue: string, type: string, value: string, frames?: StackFrame[]]> = [
    [
      "OTTERCHAT-3B",
      "Error",
      'The Server Reference ID did not match the expected format. Received "null".\nRead more: https://nextjs.org/docs/messages/failed-to-find-server-action',
    ],
    ["OTTERCHAT-3A", "Error", "Cannot have cyclic thenables."],
    ["OTTERCHAT-1P", "Error", "Invalid forward reference."],
    ["OTTERCHAT-17", "Error", "Invalid Server Actions request."],
    ["OTTERCHAT-1A", "TypeError", "CreateListFromArrayLike called on non-object"],
    ["OTTERCHAT-19", "TypeError", "Cannot read properties of null (reading 'length')"],
    [
      "OTTERCHAT-3C",
      "SyntaxError",
      'Unexpected token \'u\', ..."","bound":undefined}" is not valid JSON',
      [...FRAMEWORK_FRAMES, { filename: "<anonymous>", module: "<anonymous>", function: "JSON.parse" }],
    ],
  ];

  for (const [issue, type, value, frames] of decoderRejections) {
    it(`drops ${issue}: ${type} "${value.split("\n")[0]}" from a forged server-action payload`, () => {
      assert.equal(dropServerActionProbeEvents(onRequestErrorEvent({ type, value, frames })), null);
    });
  }
});

describe("dropServerActionProbeEvents still reports genuine errors", () => {
  it("keeps 'Sign in to continue.' thrown by a real server action in app/actions", () => {
    const event = onRequestErrorEvent({ value: "Sign in to continue.", frames: APP_ACTION_FRAMES });
    assert.equal(isServerActionProbeEvent(event), false);
    assert.equal(dropServerActionProbeEvents(event), event);
  });

  it("keeps a generic TypeError from a real server action when app code is on the stack", () => {
    const event = onRequestErrorEvent({
      type: "TypeError",
      value: "Cannot read properties of null (reading 'length')",
      frames: APP_ACTION_FRAMES,
    });
    assert.equal(dropServerActionProbeEvents(event), event);
  });

  it("keeps a generic TypeError from a server action when the event has no stack trace", () => {
    const event = onRequestErrorEvent({
      type: "TypeError",
      value: "CreateListFromArrayLike called on non-object",
      frames: [],
    });
    assert.equal(dropServerActionProbeEvents(event), event);
  });

  it("keeps the same Next/React messages on non-action routes (render, route handler, no nextjs context)", () => {
    for (const routeType of ["render", "route", null]) {
      const event = onRequestErrorEvent({ value: OTTERCHAT_F_MESSAGE, routeType });
      assert.equal(dropServerActionProbeEvents(event), event, `route_type=${routeType}`);
    }
  });

  it("keeps non-action route errors such as page render failures", () => {
    const event = onRequestErrorEvent({ value: "Database persistence is not enabled.", routeType: "render" });
    assert.equal(dropServerActionProbeEvents(event), event);
  });

  it("keeps an app error from a server action whose linked cause is a framework-only JSON SyntaxError", () => {
    const event = onRequestErrorEvent({ value: "Failed query: insert into chats ...", frames: APP_ACTION_FRAMES });
    event.exception!.values!.unshift({
      type: "SyntaxError",
      value: "Unexpected token 'u', \"undefined\" is not valid JSON",
      stacktrace: { frames: [...FRAMEWORK_FRAMES, { filename: "<anonymous>", function: "JSON.parse" }] },
    });
    assert.equal(dropServerActionProbeEvents(event), event);
  });

  it("keeps an app error whose message only embeds Next's rejection text (e.g. a query echoing caller input)", () => {
    const event = onRequestErrorEvent({
      value: `Failed query: delete from "chats" where "chats"."id" = $1\nparams: ${OTTERCHAT_F_MESSAGE}`,
      frames: APP_ACTION_FRAMES,
    });
    assert.equal(dropServerActionProbeEvents(event), event);
  });

  it("keeps server-action events that have no exception message", () => {
    const event: ErrorEvent = { type: undefined, contexts: { nextjs: { route_type: "action" } } };
    assert.equal(dropServerActionProbeEvents(event), event);
  });
});

describe("Sentry server and edge init wire dropServerActionProbeEvents into beforeSend", () => {
  for (const file of ["sentry.server.config.ts", "sentry.edge.config.ts"]) {
    it(`${file} sets beforeSend: dropServerActionProbeEvents`, () => {
      const source = readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
      assert.match(
        source,
        /import\s*\{\s*dropServerActionProbeEvents\s*\}\s*from\s*["'](?:\.\/|@\/)lib\/sentry-server-action-probes["']/,
        `${file} must import dropServerActionProbeEvents from lib/sentry-server-action-probes`,
      );
      assert.match(source, /beforeSend:\s*dropServerActionProbeEvents\b/, `${file} must set beforeSend`);
    });
  }
});
