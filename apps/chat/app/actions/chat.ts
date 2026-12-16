"use server";

import type { HandleMessageStreamEvent, SessionState } from "eve/client";
import {
  appendChatEvent,
  clearChatPendingMessage,
  createChat,
  deleteChatForUser,
  listChatsByUser,
  markChatPendingMessage,
  saveChatSnapshot,
  saveChatSessionState,
  skipChatAuthorization,
} from "@/lib/db/queries";
import { assertChatMessageLength } from "@/lib/chat/limits";
import { getServerViewer } from "@/lib/session";
import { getSetupStatus } from "@/lib/setup";
import { guardDatabaseViewer } from "@/lib/viewer-guard";

export async function createChatAction(input?: { readonly pendingUserMessage?: string }) {
  const guard = await requireViewer();

  if (!guard.ok) {
    return guard;
  }

  const { viewer } = guard;

  if (input?.pendingUserMessage) {
    assertChatMessageLength(input.pendingUserMessage);
  }

  return createChat(viewer.id, {
    pendingUserMessage: input?.pendingUserMessage,
  });
}

export async function saveChatSnapshotAction(input: {
  readonly chatId: string;
  readonly events: readonly HandleMessageStreamEvent[];
  readonly session: SessionState;
}) {
  const guard = await requireViewer();

  if (!guard.ok) {
    return guard;
  }

  const { viewer } = guard;

  await saveChatSnapshot({
    chatId: input.chatId,
    events: input.events,
    session: input.session,
    userId: viewer.id,
  });

  return { ok: true };
}

export async function markChatPendingMessageAction(input: {
  readonly chatId: string;
  readonly message: string;
}) {
  const guard = await requireViewer();

  if (!guard.ok) {
    return guard;
  }

  const { viewer } = guard;

  assertChatMessageLength(input.message);

  return markChatPendingMessage({
    chatId: input.chatId,
    message: input.message,
    userId: viewer.id,
  });
}

export async function clearChatPendingMessageAction(chatId: string) {
  const guard = await requireViewer();

  if (!guard.ok) {
    return guard;
  }

  const { viewer } = guard;

  await clearChatPendingMessage({
    chatId,
    userId: viewer.id,
  });

  return { ok: true };
}

export async function skipChatAuthorizationAction(input: {
  readonly chatId: string;
  readonly events: readonly HandleMessageStreamEvent[];
  readonly session: SessionState;
}) {
  const guard = await requireViewer();

  if (!guard.ok) {
    return guard;
  }

  const { viewer } = guard;

  return skipChatAuthorization({
    chatId: input.chatId,
    events: input.events,
    session: input.session,
    userId: viewer.id,
  });
}

export async function appendChatEventAction(input: {
  readonly chatId: string;
  readonly event: HandleMessageStreamEvent;
  readonly eventIndex: number;
}) {
  const guard = await requireViewer();

  if (!guard.ok) {
    return guard;
  }

  const { viewer } = guard;

  await appendChatEvent({
    chatId: input.chatId,
    event: input.event,
    eventIndex: input.eventIndex,
    userId: viewer.id,
  });

  return { ok: true };
}

export async function saveChatSessionStateAction(input: {
  readonly chatId: string;
  readonly session: SessionState;
}) {
  const guard = await requireViewer();

  if (!guard.ok) {
    return guard;
  }

  const { viewer } = guard;

  await saveChatSessionState({
    chatId: input.chatId,
    session: input.session,
    userId: viewer.id,
  });

  return { ok: true };
}

export async function deleteChatAction(chatId: string) {
  const guard = await requireViewer();

  if (!guard.ok) {
    return guard;
  }

  const { viewer } = guard;

  await deleteChatForUser(chatId, viewer.id);

  return listChatsByUser(viewer.id);
}

async function requireViewer() {
  const setupStatus = await getSetupStatus();

  return guardDatabaseViewer(setupStatus.storageMode, () =>
    getServerViewer(setupStatus),
  );
}
