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
  startAnonymousChat,
} from "@/lib/chat/anon-actions";
import { importChat } from "@/lib/db/queries";
import { getServerViewer } from "@/lib/session";
import { getSetupStatus } from "@/lib/setup";

export async function startAnonymousChatAction() {
  return startAnonymousChat({
    ensureAnonSession: async () => {
      const cookieStore = await cookies();
      const existingAnonId = verifyAnonSessionToken(
        cookieStore.get(ANON_SESSION_COOKIE_NAME)?.value,
      );

      if (existingAnonId) {
        return;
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
    },
    getViewer: getServerViewer,
    setupStatus: await getSetupStatus(),
  });
}

export async function claimAnonChatAction(input: AnonChatClaimInput) {
  return claimAnonChat(input, {
    clearAnonSession: async () => {
      const cookieStore = await cookies();
      cookieStore.delete(ANON_SESSION_COOKIE_NAME);
    },
    getViewer: getServerViewer,
    importChat,
    setupStatus: await getSetupStatus(),
  });
}
