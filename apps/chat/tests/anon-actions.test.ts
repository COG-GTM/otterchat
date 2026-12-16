import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import {
  type AnonChatClaimInput,
  CLAIM_MAX_EVENTS,
  claimAnonChat,
  SIGN_IN_REQUIRED_ERROR,
  startAnonymousChat,
} from "../lib/chat/anon-actions.ts";
import type { SetupStatus, Viewer } from "../lib/chat/types.ts";

const neonDatabaseSetup = {
  appReady: true,
  authMode: "neon",
  storageMode: "database",
} as SetupStatus;
const viewer: Viewer = { email: "otter@example.com", id: "user-1", image: null, name: "Otter" };
const input = {
  events: [],
  session: {},
  title: "Anon chat",
} as unknown as AnonChatClaimInput;
const tooLarge = {
  ...input,
  events: Array.from({ length: CLAIM_MAX_EVENTS + 1 }),
} as unknown as AnonChatClaimInput;

function harness(overrides: { viewer?: Viewer | null; setupStatus?: Partial<SetupStatus> } = {}) {
  const calls = { clearAnonSession: 0, ensureAnonSession: 0, imported: [] as string[] };
  const setupStatus = { ...neonDatabaseSetup, ...overrides.setupStatus } as SetupStatus;
  const getViewer = async () => ("viewer" in overrides ? (overrides.viewer ?? null) : viewer);

  return {
    calls,
    claimDeps: {
      clearAnonSession: async () => {
        calls.clearAnonSession += 1;
      },
      getViewer,
      importChat: async (userId: string, claimInput: AnonChatClaimInput) => {
        calls.imported.push(userId);
        return { id: "chat-1", title: claimInput.title };
      },
      setupStatus,
    },
    startDeps: {
      ensureAnonSession: async () => {
        calls.ensureAnonSession += 1;
      },
      getViewer,
      setupStatus,
    },
  };
}

describe("claimAnonChat", () => {
  it("returns a sign-in result instead of throwing for unauthenticated callers (OTTERCHAT-T)", async () => {
    const { calls, claimDeps } = harness({ viewer: null });

    const result = await claimAnonChat(input, claimDeps);

    assert.deepEqual(result, { ok: false, error: SIGN_IN_REQUIRED_ERROR });
    assert.equal(SIGN_IN_REQUIRED_ERROR, "Sign in to continue.");
    assert.deepEqual(calls, { clearAnonSession: 0, ensureAnonSession: 0, imported: [] });
  });

  it("imports the chat for the signed-in viewer and clears the anon session", async () => {
    const { calls, claimDeps } = harness();

    const result = await claimAnonChat(input, claimDeps);

    assert.deepEqual(result, { ok: true, chat: { id: "chat-1", title: "Anon chat" } });
    assert.deepEqual(calls.imported, ["user-1"]);
    assert.equal(calls.clearAnonSession, 1);
  });

  it("checks auth before the size limit so oversized anonymous payloads still get the sign-in result", async () => {
    const result = await claimAnonChat(tooLarge, harness({ viewer: null }).claimDeps);

    assert.equal(result.ok, false);
  });

  it("still throws (and reaches Sentry) for operational failures", async () => {
    await assert.rejects(
      claimAnonChat(input, harness({ setupStatus: { storageMode: "browser" } }).claimDeps),
      /Database persistence is not enabled/,
    );
    await assert.rejects(
      claimAnonChat(input, harness({ setupStatus: { appReady: false }, viewer: null }).claimDeps),
      /Chat is not available right now/,
    );

    const { calls, claimDeps } = harness();
    await assert.rejects(claimAnonChat(tooLarge, claimDeps), /Chat is too large to claim/);
    assert.equal(calls.clearAnonSession, 0);
  });
});

describe("startAnonymousChat", () => {
  it("creates an anon session for signed-out visitors", async () => {
    const { calls, startDeps } = harness({ viewer: null });

    assert.deepEqual(await startAnonymousChat(startDeps), { ok: true });
    assert.equal(calls.ensureAnonSession, 1);
  });

  it("skips the anon session for signed-in viewers", async () => {
    const { calls, startDeps } = harness();

    assert.deepEqual(await startAnonymousChat(startDeps), { ok: true });
    assert.equal(calls.ensureAnonSession, 0);
  });

  it("returns a sign-in result when anonymous chat is not offered (non-neon auth)", async () => {
    const { calls, startDeps } = harness({ setupStatus: { authMode: "local-dev" }, viewer: null });

    assert.deepEqual(await startAnonymousChat(startDeps), {
      ok: false,
      error: SIGN_IN_REQUIRED_ERROR,
    });
    assert.equal(calls.ensureAnonSession, 0);
  });

  it("throws when the app is not ready", async () => {
    await assert.rejects(
      startAnonymousChat(harness({ setupStatus: { appReady: false } }).startDeps),
      /Chat is not available right now/,
    );
  });
});

describe("anon server actions", () => {
  const source = readFileSync(new URL("../app/actions/anon.ts", import.meta.url), "utf8");

  it("delegate to the tested helpers and never throw the sign-in error", () => {
    assert.doesNotMatch(source, /throw new Error\(\s*["']Sign in to continue/);
    assert.match(source, /return startAnonymousChat\(/);
    assert.match(source, /return claimAnonChat\(/);
  });
});
