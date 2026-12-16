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
import {
  appendChatEventInputSchema,
  chatIdInputSchema,
  chatSessionStateInputSchema,
  chatSnapshotInputSchema,
  createChatInputSchema,
  markChatPendingMessageInputSchema,
  parseChatActionInput,
} from "@/lib/chat/action-input";
import { assertChatMessageLength } from "@/lib/chat/limits";
import { getServerViewer } from "@/lib/session";
import { getSetupStatus } from "@/lib/setup";

export async function createChatAction(rawInput?: { readonly pendingUserMessage?: string }) {
  const viewer = await requireViewer();
  const input = parseChatActionInput(createChatInputSchema, rawInput);

  if (input?.pendingUserMessage) {
    assertChatMessageLength(input.pendingUserMessage);
  }

  return createChat(viewer.id, {
    pendingUserMessage: input?.pendingUserMessage,
  });
}

export async function saveChatSnapshotAction(rawInput: {
  readonly chatId: string;
  readonly events: readonly HandleMessageStreamEvent[];
  readonly session: SessionState;
}) {
  const viewer = await requireViewer();
  const input = parseChatActionInput(chatSnapshotInputSchema, rawInput);

  await saveChatSnapshot({
    chatId: input.chatId,
    events: input.events,
    session: input.session,
    userId: viewer.id,
  });

  return { ok: true };
}

export async function markChatPendingMessageAction(rawInput: {
  readonly chatId: string;
  readonly message: string;
}) {
  const viewer = await requireViewer();
  const input = parseChatActionInput(markChatPendingMessageInputSchema, rawInput);

  assertChatMessageLength(input.message);

  return markChatPendingMessage({
    chatId: input.chatId,
    message: input.message,
    userId: viewer.id,
  });
}

export async function clearChatPendingMessageAction(rawChatId: string) {
  const viewer = await requireViewer();
  const chatId = parseChatActionInput(chatIdInputSchema, rawChatId);

  await clearChatPendingMessage({
    chatId,
    userId: viewer.id,
  });

  return { ok: true };
}

export async function skipChatAuthorizationAction(rawInput: {
  readonly chatId: string;
  readonly events: readonly HandleMessageStreamEvent[];
  readonly session: SessionState;
}) {
  const viewer = await requireViewer();
  const input = parseChatActionInput(chatSnapshotInputSchema, rawInput);

  return skipChatAuthorization({
    chatId: input.chatId,
    events: input.events,
    session: input.session,
    userId: viewer.id,
  });
}

export async function appendChatEventAction(rawInput: {
  readonly chatId: string;
  readonly event: HandleMessageStreamEvent;
  readonly eventIndex: number;
}) {
  const viewer = await requireViewer();
  const input = parseChatActionInput(appendChatEventInputSchema, rawInput);

  await appendChatEvent({
    chatId: input.chatId,
    event: input.event,
    eventIndex: input.eventIndex,
    userId: viewer.id,
  });

  return { ok: true };
}

export async function saveChatSessionStateAction(rawInput: {
  readonly chatId: string;
  readonly session: SessionState;
}) {
  const viewer = await requireViewer();
  const input = parseChatActionInput(chatSessionStateInputSchema, rawInput);

  await saveChatSessionState({
    chatId: input.chatId,
    session: input.session,
    userId: viewer.id,
  });

  return { ok: true };
}

export async function deleteChatAction(rawChatId: string) {
  const viewer = await requireViewer();
  const chatId = parseChatActionInput(chatIdInputSchema, rawChatId);

  await deleteChatForUser(chatId, viewer.id);

  return listChatsByUser(viewer.id);
}

async function requireViewer() {
  const setupStatus = await getSetupStatus();

  if (setupStatus.storageMode !== "database") {
    throw new Error("Database persistence is not enabled.");
  }

  const viewer = await getServerViewer(setupStatus);

  if (!viewer) {
    throw new Error("Sign in to continue.");
  }

  return viewer;
}
