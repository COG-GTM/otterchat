import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import {
  guardDatabaseViewer,
  isUnauthenticatedResult,
  unwrapAuthenticatedResult,
} from "../lib/viewer-guard.ts";

const viewer = { id: "user_123" };

function readSource(path: string) {
  return readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
}

function functionBody(source: string, signature: string) {
  const start = source.indexOf(signature);
  assert.notEqual(start, -1, `missing ${signature}`);
  const next = source.indexOf("\nexport async function", start + signature.length);
  const helper = source.indexOf("\nasync function", start + signature.length);
  const ends = [next, helper].filter((index) => index !== -1);
  return source.slice(start, ends.length > 0 ? Math.min(...ends) : undefined);
}

describe("guardDatabaseViewer (server action auth guard, OTTERCHAT-T / OTTERCHAT-V)", () => {
  it("returns { ok: false, error: 'unauthenticated' } instead of throwing when there is no signed-in viewer", async () => {
    const result = await guardDatabaseViewer("database", async () => null);

    assert.deepEqual(result, { ok: false, error: "unauthenticated" });
  });

  it("does not reject for an unauthenticated caller (no unhandled 'Sign in to continue.' server error)", async () => {
    await assert.doesNotReject(guardDatabaseViewer("database", async () => null));
  });

  it("lets an authenticated caller proceed with their viewer", async () => {
    const result = await guardDatabaseViewer("database", async () => viewer);

    assert.deepEqual(result, { ok: true, viewer });
  });

  it("still throws 'Database persistence is not enabled.' in browser storage mode without loading the viewer", async () => {
    let viewerLoaded = false;

    await assert.rejects(
      guardDatabaseViewer("browser", async () => {
        viewerLoaded = true;
        return viewer;
      }),
      { message: "Database persistence is not enabled." },
    );
    assert.equal(viewerLoaded, false);
  });
});

describe("unwrapAuthenticatedResult (client callers of chat.ts actions)", () => {
  it("rejects locally with 'Sign in to continue.' for an unauthenticated result so existing client error handling still runs", () => {
    assert.throws(
      () => unwrapAuthenticatedResult({ ok: false, error: "unauthenticated" }),
      { message: "Sign in to continue." },
    );
  });

  it("passes authenticated results through unchanged", () => {
    const chat = { id: "chat_1", title: "Hi" };

    assert.equal(unwrapAuthenticatedResult(chat), chat);
    assert.deepEqual(unwrapAuthenticatedResult({ ok: true }), { ok: true });
    assert.deepEqual(unwrapAuthenticatedResult([]), []);
  });

  it("only treats the exact unauthenticated shape as unauthenticated", () => {
    assert.equal(isUnauthenticatedResult({ ok: false, error: "unauthenticated" }), true);
    assert.equal(isUnauthenticatedResult({ ok: false, error: "other" }), false);
    assert.equal(isUnauthenticatedResult({ ok: true }), false);
    assert.equal(isUnauthenticatedResult(null), false);
  });
});

describe("server actions return the unauthenticated result instead of throwing", () => {
  it("claimAnonChatAction returns the guard result before any throw and no longer throws 'Sign in to continue.'", () => {
    const source = readSource("app/actions/anon.ts");
    const body = functionBody(source, "export async function claimAnonChatAction");
    const guardIndex = body.indexOf("await guardDatabaseViewer(");

    assert.match(
      source,
      /import\s*\{\s*guardDatabaseViewer\s*\}\s*from\s*["']@\/lib\/viewer-guard["']/,
    );
    assert.notEqual(guardIndex, -1, "claimAnonChatAction must call guardDatabaseViewer");
    assert.doesNotMatch(body.slice(0, guardIndex), /\bthrow\b/);
    assert.match(body, /if \(!guard\.ok\) \{\s*return guard;\s*\}/);
    assert.doesNotMatch(body, /Sign in to continue\./);
  });

  it("app/actions/chat.ts requireViewer delegates to guardDatabaseViewer and never throws 'Sign in to continue.'", () => {
    const source = readSource("app/actions/chat.ts");
    const requireViewer = source.slice(source.indexOf("async function requireViewer"));

    assert.match(requireViewer, /return guardDatabaseViewer\(/);
    assert.doesNotMatch(source, /Sign in to continue\./);
  });

  const chatActions = [
    "createChatAction",
    "saveChatSnapshotAction",
    "markChatPendingMessageAction",
    "clearChatPendingMessageAction",
    "skipChatAuthorizationAction",
    "appendChatEventAction",
    "saveChatSessionStateAction",
    "deleteChatAction",
  ];

  for (const action of chatActions) {
    it(`${action} returns the unauthenticated result from requireViewer before using the viewer`, () => {
      const body = functionBody(
        readSource("app/actions/chat.ts"),
        `export async function ${action}(`,
      );

      assert.match(
        body,
        /const guard = await requireViewer\(\);\s*if \(!guard\.ok\) \{\s*return guard;\s*\}\s*const \{ viewer \} = guard;/,
      );
    });

    it(`lib/chat/persistence-client.ts unwraps ${action}'s result`, () => {
      assert.match(
        readSource("lib/chat/persistence-client.ts"),
        new RegExp(String.raw`unwrapAuthenticatedResult\(await ${action}\(`),
      );
    });
  }
});
