import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import { isAnonymousTurbopackChunkPushError } from "../lib/sentry-turbopack-filter.ts";

const RUNTIME_FRAMES = [
  {
    filename: "[turbopack]/browser/runtime/base/build-base.ts",
    abs_path: "turbopack:///[turbopack]/browser/runtime/base/build-base.ts",
    function: "registerChunk",
  },
  {
    filename: "[turbopack]/browser/runtime/dom/runtime-backend-dom.ts",
    abs_path: "turbopack:///[turbopack]/browser/runtime/dom/runtime-backend-dom.ts",
    function: "BACKEND.registerChunk",
  },
];

// Raw (un-symbolicated) frames as the browser SDK sees them in beforeSend,
// captured from `TURBOPACK.push([document.currentScript, {}])` on a local build.
const MINIFIED_RUNTIME_FRAMES = [
  {
    filename: "https://otterchat.cognitiongtm.app/_next/static/chunks/turbopack-1twodt11nhf9i.js",
    abs_path: "https://otterchat.cognitiongtm.app/_next/static/chunks/turbopack-1twodt11nhf9i.js",
    function: "Object.D [as push]",
  },
  {
    filename: "https://otterchat.cognitiongtm.app/_next/static/chunks/turbopack-1twodt11nhf9i.js",
    abs_path: "https://otterchat.cognitiongtm.app/_next/static/chunks/turbopack-1twodt11nhf9i.js",
    function: "Object.registerChunk",
  },
];

const ANONYMOUS_CALLER_FRAMES = [
  { filename: "<anonymous>", lineno: 1, colno: 118 },
  { filename: "<anonymous>", lineno: 1, colno: 32 },
];

function otherChunksEvent(frames?: Array<Record<string, string | number>>) {
  return {
    exception: {
      values: [
        {
          type: "TypeError",
          value: "t.otherChunks is not iterable",
          ...(frames ? { stacktrace: { frames } } : {}),
        },
      ],
    },
  };
}

describe("isAnonymousTurbopackChunkPushError (OTTERCHAT-39)", () => {
  it("drops `otherChunks is not iterable` when TURBOPACK.push was called from <anonymous> (console/eval) code", () => {
    assert.equal(
      isAnonymousTurbopackChunkPushError(otherChunksEvent([...ANONYMOUS_CALLER_FRAMES, ...RUNTIME_FRAMES])),
      true,
    );
  });

  it("drops the same error when the runtime frames are still minified /_next/static/chunks/turbopack-*.js URLs", () => {
    assert.equal(
      isAnonymousTurbopackChunkPushError(
        otherChunksEvent([...ANONYMOUS_CALLER_FRAMES, ...MINIFIED_RUNTIME_FRAMES]),
      ),
      true,
    );
  });

  it("keeps `otherChunks is not iterable` when a real /_next/static chunk is the caller (genuine chunk bug)", () => {
    const realChunkCaller = {
      filename: "https://otterchat.cognitiongtm.app/_next/static/chunks/0f3a9c2e1b.js",
      abs_path: "https://otterchat.cognitiongtm.app/_next/static/chunks/0f3a9c2e1b.js",
      function: "<unknown>",
    };
    assert.equal(
      isAnonymousTurbopackChunkPushError(otherChunksEvent([realChunkCaller, ...RUNTIME_FRAMES])),
      false,
    );
    assert.equal(
      isAnonymousTurbopackChunkPushError(
        otherChunksEvent([ANONYMOUS_CALLER_FRAMES[0], realChunkCaller, ...RUNTIME_FRAMES]),
      ),
      false,
    );
  });

  it("keeps `otherChunks is not iterable` when the runtime drains its startup queue via native Array.forEach (<anonymous>, no line)", () => {
    const nativeForEach = { filename: "<anonymous>", function: "Array.forEach" };
    assert.equal(
      isAnonymousTurbopackChunkPushError(
        otherChunksEvent([MINIFIED_RUNTIME_FRAMES[0], nativeForEach, ...MINIFIED_RUNTIME_FRAMES]),
      ),
      false,
    );
  });

  it("keeps `otherChunks is not iterable` when the event has no stacktrace (origin unknown)", () => {
    assert.equal(isAnonymousTurbopackChunkPushError(otherChunksEvent()), false);
    assert.equal(isAnonymousTurbopackChunkPushError(otherChunksEvent([])), false);
  });

  it("keeps `otherChunks is not iterable` when only runtime frames are present (no caller to attribute)", () => {
    assert.equal(isAnonymousTurbopackChunkPushError(otherChunksEvent(RUNTIME_FRAMES)), false);
  });

  it("keeps `otherChunks is not iterable` with only <anonymous> frames but no Turbopack runtime frame", () => {
    assert.equal(isAnonymousTurbopackChunkPushError(otherChunksEvent(ANONYMOUS_CALLER_FRAMES)), false);
  });

  it("keeps unrelated errors even when every frame is <anonymous>", () => {
    const event = {
      exception: {
        values: [
          {
            type: "TypeError",
            value: "Cannot read properties of undefined (reading 'map')",
            stacktrace: { frames: [...ANONYMOUS_CALLER_FRAMES, ...RUNTIME_FRAMES] },
          },
        ],
      },
    };
    assert.equal(isAnonymousTurbopackChunkPushError(event), false);
  });

  it("keeps a non-TypeError whose message mentions otherChunks", () => {
    const event = {
      exception: {
        values: [
          {
            type: "Error",
            value: "t.otherChunks is not iterable",
            stacktrace: { frames: [...ANONYMOUS_CALLER_FRAMES, ...RUNTIME_FRAMES] },
          },
        ],
      },
    };
    assert.equal(isAnonymousTurbopackChunkPushError(event), false);
  });

  it("keeps the event when a linked cause or AggregateError member is an unrelated error", () => {
    const [matching] = otherChunksEvent([...ANONYMOUS_CALLER_FRAMES, ...RUNTIME_FRAMES]).exception.values;
    const unrelated = {
      type: "Error",
      value: "chat stream failed",
      stacktrace: {
        frames: [{ filename: "https://otterchat.cognitiongtm.app/_next/static/chunks/0f3a9c2e1b.js", lineno: 1 }],
      },
    };
    assert.equal(isAnonymousTurbopackChunkPushError({ exception: { values: [unrelated, matching] } }), false);
    assert.equal(isAnonymousTurbopackChunkPushError({ exception: { values: [matching, unrelated] } }), false);
  });

  it("keeps events with no exception (messages, transactions)", () => {
    assert.equal(isAnonymousTurbopackChunkPushError({}), false);
    assert.equal(isAnonymousTurbopackChunkPushError({ exception: { values: [] } }), false);
  });
});

describe("instrumentation-client.ts drops anonymous Turbopack chunk-push errors in beforeSend", () => {
  it("wires isAnonymousTurbopackChunkPushError into Sentry.init({ beforeSend })", () => {
    const source = readFileSync(new URL("../instrumentation-client.ts", import.meta.url), "utf8");
    assert.match(
      source,
      /import\s*\{\s*isAnonymousTurbopackChunkPushError\s*\}\s*from\s*["'](?:\.\/|@\/)lib\/sentry-turbopack-filter["']/,
      "instrumentation-client.ts must import isAnonymousTurbopackChunkPushError from lib/sentry-turbopack-filter",
    );
    assert.match(
      source,
      /beforeSend:\s*\(\s*event\s*\)\s*=>\s*\(?\s*isAnonymousTurbopackChunkPushError\(\s*event\s*\)\s*\?\s*null\s*:\s*event\s*\)?/,
      "instrumentation-client.ts must return null from beforeSend for isAnonymousTurbopackChunkPushError(event)",
    );
  });
});
