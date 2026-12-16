import { verifyAnonSessionToken } from "../anon-session.ts";
import type { ActiveChat, Viewer } from "./types.ts";

// Right after sign-in the auth callback reloads the anonymous chat URL. That chat only lives in
// browser storage until the shell claims it (deleting the anon session cookie) and replaces the
// route, so a 404 streamed into the already-sent shell would race the claim navigation and fail
// hydration (React #419). Only 404 once no unclaimed anonymous session remains.
export function isChatRouteNotFound({
  activeChat,
  anonSessionToken,
  appReady,
  usesDatabase,
  viewer,
}: {
  readonly activeChat: ActiveChat | null;
  readonly anonSessionToken: string | undefined;
  readonly appReady: boolean;
  readonly usesDatabase: boolean;
  readonly viewer: Viewer | null;
}) {
  if (!viewer || !appReady || !usesDatabase || activeChat) {
    return false;
  }

  return !verifyAnonSessionToken(anonSessionToken);
}
