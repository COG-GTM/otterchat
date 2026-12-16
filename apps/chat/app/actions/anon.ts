"use server";

import { cookies } from "next/headers";
import {
  ANON_SESSION_COOKIE_NAME,
  ANON_SESSION_MAX_AGE,
  createAnonSessionToken,
  verifyAnonSessionToken,
} from "@/lib/anon-session";
import {
  type AnonChatClaimInput,
  claimAnonChat,
  SIGN_IN_REQUIRED,
} from "@/lib/chat/anon-actions";
import { importChat } from "@/lib/db/queries";
import { getServerViewer } from "@/lib/session";
import { getSetupStatus } from "@/lib/setup";

export async function startAnonymousChatAction() {
  const setupStatus = await getSetupStatus();

  if (!setupStatus.appReady || setupStatus.authMode !== "neon") {
    return SIGN_IN_REQUIRED;
  }

  const viewer = await getServerViewer(setupStatus);

  if (viewer) {
    return { ok: true as const };
  }

  const cookieStore = await cookies();
  const existingAnonId = verifyAnonSessionToken(
    cookieStore.get(ANON_SESSION_COOKIE_NAME)?.value,
  );

  if (existingAnonId) {
    return { ok: true as const };
  }

  cookieStore.set(
    ANON_SESSION_COOKIE_NAME,
    createAnonSessionToken(crypto.randomUUID()),
    {
      httpOnly: true,
      maxAge: ANON_SESSION_MAX_AGE,
      path: "/",
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
    },
  );

  return { ok: true as const };
}

export async function claimAnonChatAction(input: AnonChatClaimInput) {
  const result = await claimAnonChat(input, {
    getViewer: getServerViewer,
    importChat,
    setupStatus: await getSetupStatus(),
  });

  if (result.ok) {
    const cookieStore = await cookies();
    cookieStore.delete(ANON_SESSION_COOKIE_NAME);
  }

  return result;
}
