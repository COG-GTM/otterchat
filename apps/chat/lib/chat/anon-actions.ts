import type { HandleMessageStreamEvent, SessionState } from "eve/client";

import type { SetupStatus, Viewer } from "./types.ts";

export const SIGN_IN_REQUIRED_ERROR = "Sign in to continue.";
export const CLAIM_MAX_EVENTS = 2_000;

// Returned (not thrown) so unauthenticated calls are not reported as
// unhandled server action errors by Sentry's onRequestError hook.
export type SignInRequiredResult = {
  readonly ok: false;
  readonly error: typeof SIGN_IN_REQUIRED_ERROR;
};

export const SIGN_IN_REQUIRED: SignInRequiredResult = {
  ok: false,
  error: SIGN_IN_REQUIRED_ERROR,
};

export type AnonChatClaimInput = {
  readonly events: readonly HandleMessageStreamEvent[];
  readonly session: SessionState;
  readonly title: string;
};

export async function startAnonymousChat({
  ensureAnonSession,
  getViewer,
  setupStatus,
}: {
  readonly ensureAnonSession: () => Promise<void>;
  readonly getViewer: (setupStatus: SetupStatus) => Promise<Viewer | null>;
  readonly setupStatus: SetupStatus;
}): Promise<{ readonly ok: true } | SignInRequiredResult> {
  if (!setupStatus.appReady) {
    throw new Error("Chat is not available right now.");
  }

  if (setupStatus.authMode !== "neon") {
    return SIGN_IN_REQUIRED;
  }

  if (!(await getViewer(setupStatus))) {
    await ensureAnonSession();
  }

  return { ok: true };
}

export async function claimAnonChat<TChat>(
  input: AnonChatClaimInput,
  {
    clearAnonSession,
    getViewer,
    importChat,
    setupStatus,
  }: {
    readonly clearAnonSession: () => Promise<void>;
    readonly getViewer: (setupStatus: SetupStatus) => Promise<Viewer | null>;
    readonly importChat: (userId: string, input: AnonChatClaimInput) => Promise<TChat>;
    readonly setupStatus: SetupStatus;
  },
): Promise<{ readonly ok: true; readonly chat: TChat } | SignInRequiredResult> {
  if (setupStatus.storageMode !== "database") {
    throw new Error("Database persistence is not enabled.");
  }

  if (!setupStatus.appReady) {
    throw new Error("Chat is not available right now.");
  }

  const viewer = await getViewer(setupStatus);

  if (!viewer) {
    return SIGN_IN_REQUIRED;
  }

  if (input.events.length > CLAIM_MAX_EVENTS) {
    throw new Error("Chat is too large to claim.");
  }

  const chat = await importChat(viewer.id, input);
  await clearAnonSession();

  return { ok: true, chat };
}
