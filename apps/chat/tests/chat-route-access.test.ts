import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";

import { createAnonSessionToken } from "../lib/anon-session.ts";
import { isChatRouteNotFound } from "../lib/chat/chat-route-access.ts";

const viewer = { id: "user-1" } as Parameters<typeof isChatRouteNotFound>[0]["viewer"];
const activeChat = { id: "chat-1" } as Parameters<typeof isChatRouteNotFound>[0]["activeChat"];
const signedInMissingChat = {
  activeChat: null,
  anonSessionToken: undefined,
  appReady: true,
  usesDatabase: true,
  viewer,
};

describe("isChatRouteNotFound", () => {
  beforeEach(() => {
    process.env.NEON_AUTH_COOKIE_SECRET = "test-cookie-secret";
  });

  it("does not 404 the anonymous chat a viewer lands on right after sign-in (OTTERCHAT-P)", () => {
    assert.equal(
      isChatRouteNotFound({
        ...signedInMissingChat,
        anonSessionToken: createAnonSessionToken("anon-1"),
      }),
      false,
    );
  });

  it("404s a missing chat for a signed-in viewer without an anonymous session", () => {
    assert.equal(isChatRouteNotFound(signedInMissingChat), true);
  });

  it("404s when the anonymous session cookie is expired, tampered with or unverifiable", () => {
    const thirtyOneDaysAgo = Date.now() - 31 * 24 * 60 * 60 * 1000;

    assert.equal(
      isChatRouteNotFound({
        ...signedInMissingChat,
        anonSessionToken: createAnonSessionToken("anon-1", thirtyOneDaysAgo),
      }),
      true,
    );
    assert.equal(
      isChatRouteNotFound({
        ...signedInMissingChat,
        anonSessionToken: `${createAnonSessionToken("anon-1")}x`,
      }),
      true,
    );

    const token = createAnonSessionToken("anon-1");
    delete process.env.NEON_AUTH_COOKIE_SECRET;
    assert.equal(isChatRouteNotFound({ ...signedInMissingChat, anonSessionToken: token }), true);
  });

  it("never 404s a chat the viewer owns", () => {
    assert.equal(isChatRouteNotFound({ ...signedInMissingChat, activeChat }), false);
  });

  it("never 404s without database-backed, signed-in data to prove the chat is inaccessible", () => {
    assert.equal(isChatRouteNotFound({ ...signedInMissingChat, viewer: null }), false);
    assert.equal(isChatRouteNotFound({ ...signedInMissingChat, appReady: false }), false);
    assert.equal(isChatRouteNotFound({ ...signedInMissingChat, usesDatabase: false }), false);
  });
});
