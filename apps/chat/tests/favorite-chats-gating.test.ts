import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

// OTTERCHAT-N: the "Favorite chat" star rendered for signed-out users and
// clicking it was a silent no-op, which produced rage clicks.
describe("favorite chats are gated on a signed-in database viewer", () => {
  const shell = readFileSync(
    new URL("../app/_components/agent-chat-shell.tsx", import.meta.url),
    "utf8",
  );
  const showFavorites = shell.match(/const showFavorites =([\s\S]*?);/)?.[1] ?? "";
  const toggleHandler =
    shell.match(/const handleToggleFavorite = useCallback\(([\s\S]*?)\n {2}\);/)?.[1] ?? "";

  it("defines the sidebar favorites gate and toggle handler", () => {
    assert.notEqual(showFavorites, "");
    assert.notEqual(toggleHandler, "");
  });

  it("hides the star for signed-out viewers", () => {
    assert.doesNotMatch(showFavorites, /!viewerState/);
    assert.match(showFavorites, /(?<!!\s*)Boolean\(viewerState\)\s*&&/);
    assert.doesNotMatch(showFavorites, /!\s*Boolean\(viewerState\)/);
  });

  it("requires database storage and the feature flag", () => {
    assert.match(showFavorites, /favoritesEnabled\s*&&/);
    assert.match(showFavorites, /storageMode === "database"/);
    assert.doesNotMatch(showFavorites, /\|\|/);
  });

  it("passes the gated value to every sidebar instance", () => {
    const sidebarProps = [...shell.matchAll(/favoritesEnabled=\{([^}]*)\}/g)].map((m) => m[1]);
    assert.ok(sidebarProps.length >= 2, "expected desktop and mobile sidebars");
    for (const prop of sidebarProps) {
      assert.equal(prop, "showFavorites");
    }
  });

  it("does not silently swallow clicks in the toggle handler", () => {
    assert.doesNotMatch(toggleHandler, /if \(!viewerState\)\s*\{[\s\S]*?return;/);
    assert.match(toggleHandler, /setChatFavoriteAction/);
  });
});
