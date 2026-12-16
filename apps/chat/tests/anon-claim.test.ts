import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import { guardAnonChatClaim } from "../lib/anon-claim.ts";

const viewer = { id: "user_123" };

describe("guardAnonChatClaim (claimAnonChatAction auth guard, OTTERCHAT-T)", () => {
  it("returns { ok: false, error: 'unauthenticated' } instead of throwing when there is no signed-in viewer", async () => {
    const result = await guardAnonChatClaim("database", async () => null);

    assert.deepEqual(result, { ok: false, error: "unauthenticated" });
  });

  it("does not reject for an unauthenticated caller (no unhandled 'Sign in to continue.' server error)", async () => {
    await assert.doesNotReject(guardAnonChatClaim("database", async () => null));
  });

  it("lets an authenticated caller proceed with their viewer", async () => {
    const result = await guardAnonChatClaim("database", async () => viewer);

    assert.deepEqual(result, { ok: true, viewer });
  });

  it("still throws 'Database persistence is not enabled.' in browser storage mode without loading the viewer", async () => {
    let viewerLoaded = false;

    await assert.rejects(
      guardAnonChatClaim("browser", async () => {
        viewerLoaded = true;
        return viewer;
      }),
      { message: "Database persistence is not enabled." },
    );
    assert.equal(viewerLoaded, false);
  });
});

describe("claimAnonChatAction uses guardAnonChatClaim", () => {
  it("app/actions/anon.ts routes claimAnonChatAction's auth check through guardAnonChatClaim instead of throwing", () => {
    const source = readFileSync(
      new URL("../app/actions/anon.ts", import.meta.url),
      "utf8",
    );
    const claimAction = source.slice(
      source.indexOf("export async function claimAnonChatAction"),
    );

    assert.match(
      source,
      /import\s*\{\s*guardAnonChatClaim\s*\}\s*from\s*["']@\/lib\/anon-claim["']/,
    );
    assert.match(claimAction, /await guardAnonChatClaim\(/);
    assert.doesNotMatch(claimAction, /Sign in to continue\./);
  });
});
