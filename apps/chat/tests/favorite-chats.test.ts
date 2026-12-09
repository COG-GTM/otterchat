import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import { canFavoriteChats } from "../lib/chat/favorites.ts";

describe("canFavoriteChats (sidebar favorite star visibility, GOL-435 / OTTERCHAT-N)", () => {
  describe("favorite-chats-gol-435 flag ON", () => {
    const favoritesEnabled = true;

    it("hides the favorite star for signed-out users, whose clicks cannot be saved (OTTERCHAT-N rage click)", () => {
      assert.equal(
        canFavoriteChats({ favoritesEnabled, signedIn: false, storageMode: "browser" }),
        false,
      );
      assert.equal(
        canFavoriteChats({ favoritesEnabled, signedIn: false, storageMode: "database" }),
        false,
      );
    });

    it("hides the favorite star for signed-in users on browser storage (favorites are only persisted in the database)", () => {
      assert.equal(
        canFavoriteChats({ favoritesEnabled, signedIn: true, storageMode: "browser" }),
        false,
      );
    });

    it("shows the favorite star for signed-in users on database storage", () => {
      assert.equal(
        canFavoriteChats({ favoritesEnabled, signedIn: true, storageMode: "database" }),
        true,
      );
    });
  });

  describe("favorite-chats-gol-435 flag OFF", () => {
    for (const signedIn of [false, true]) {
      for (const storageMode of ["browser", "database"] as const) {
        it(`hides the favorite star (signedIn=${signedIn}, storageMode=${storageMode})`, () => {
          assert.equal(
            canFavoriteChats({ favoritesEnabled: false, signedIn, storageMode }),
            false,
          );
        });
      }
    }
  });
});

describe("AgentChatShell wires the sidebar favorite star through canFavoriteChats", () => {
  const source = readFileSync(
    new URL("../app/_components/agent-chat-shell.tsx", import.meta.url),
    "utf8",
  );

  it("passes canFavoriteChats(...) as the sidebar's favoritesEnabled prop", () => {
    assert.match(
      source,
      /const showFavorites = canFavoriteChats\(\{[^}]*favoritesEnabled[^}]*signedIn: Boolean\(viewerState\)[^}]*storageMode: setupStatusState\.storageMode[^}]*\}\)/,
      "showFavorites must be computed with canFavoriteChats({ favoritesEnabled, signedIn: Boolean(viewerState), storageMode })",
    );
    const sidebarProps = source.match(/favoritesEnabled=\{([^}]*)\}/g) ?? [];
    assert.ok(sidebarProps.length > 0, "ChatSidebar must receive favoritesEnabled");
    for (const prop of sidebarProps) {
      assert.equal(prop, "favoritesEnabled={showFavorites}");
    }
  });

  it("does not keep a silent signed-out no-op in handleToggleFavorite", () => {
    assert.doesNotMatch(source, /DEMO BUG \(intentional\): favorite icon renders for signed-out users/);
  });
});
