import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import {
  type AnonChatClaimInput,
  CLAIM_MAX_EVENTS,
  claimAnonChat,
  SIGN_IN_REQUIRED_ERROR,
} from "../lib/chat/anon-actions.ts";
import type { SetupStatus, Viewer } from "../lib/chat/types.ts";

const databaseSetup = { storageMode: "database" } as SetupStatus;
const viewer: Viewer = { email: "otter@example.com", id: "user-1", image: null, name: "Otter" };
const input = {
  events: [],
  session: {},
  title: "Anon chat",
} as unknown as AnonChatClaimInput;

function deps(overrides: { viewer?: Viewer | null; setupStatus?: SetupStatus } = {}) {
  const imported: { userId: string; input: AnonChatClaimInput }[] = [];

  return {
    imported,
    deps: {
      getViewer: async () => ("viewer" in overrides ? overrides.viewer! : viewer),
      importChat: async (userId: string, claimInput: AnonChatClaimInput) => {
        imported.push({ userId, input: claimInput });
        return { id: "chat-1", title: claimInput.title };
      },
      setupStatus: overrides.setupStatus ?? databaseSetup,
    },
  };
}

describe("claimAnonChat", () => {
  it("returns a sign-in result instead of throwing for unauthenticated callers (OTTERCHAT-T)", async () => {
    const { deps: claimDeps, imported } = deps({ viewer: null });

    const result = await claimAnonChat(input, claimDeps);

    assert.deepEqual(result, { ok: false, error: SIGN_IN_REQUIRED_ERROR });
    assert.equal(SIGN_IN_REQUIRED_ERROR, "Sign in to continue.");
    assert.equal(imported.length, 0);
  });

  it("imports the chat for the signed-in viewer", async () => {
    const { deps: claimDeps, imported } = deps();

    const result = await claimAnonChat(input, claimDeps);

    assert.deepEqual(result, { ok: true, chat: { id: "chat-1", title: "Anon chat" } });
    assert.deepEqual(imported, [{ userId: "user-1", input }]);
  });

  it("checks auth before the size limit so oversized anonymous payloads still get the sign-in result", async () => {
    const tooLarge = {
      ...input,
      events: Array.from({ length: CLAIM_MAX_EVENTS + 1 }),
    } as unknown as AnonChatClaimInput;

    const result = await claimAnonChat(tooLarge, deps({ viewer: null }).deps);

    assert.equal(result.ok, false);
  });

  it("still throws for real failures", async () => {
    await assert.rejects(
      claimAnonChat(input, deps({ setupStatus: { storageMode: "browser" } as SetupStatus }).deps),
      /Database persistence is not enabled/,
    );

    const tooLarge = {
      ...input,
      events: Array.from({ length: CLAIM_MAX_EVENTS + 1 }),
    } as unknown as AnonChatClaimInput;

    await assert.rejects(claimAnonChat(tooLarge, deps().deps), /Chat is too large to claim/);
  });
});

describe("anon server actions", () => {
  const source = readFileSync(new URL("../app/actions/anon.ts", import.meta.url), "utf8");

  it("never throw the sign-in error (thrown action errors are reported to Sentry as unhandled)", () => {
    assert.doesNotMatch(source, /throw new Error\(\s*["']Sign in to continue/);
    assert.match(source, /return SIGN_IN_REQUIRED;/);
  });
});
