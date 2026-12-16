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
  parseActionInput,
  parseChatId,
  parseChatMessage,
  parseEventIndex,
  parseJsonObject,
  parseJsonObjectList,
} from "@/lib/chat/action-input";
import { assertChatMessageLength } from "@/lib/chat/limits";
import { getServerViewer } from "@/lib/session";
import { getSetupStatus } from "@/lib/setup";

export async function createChatAction(input?: { readonly pendingUserMessage?: string }) {
  const viewer = await requireViewer();
  const rawPendingUserMessage =
    input === undefined || input === null ? undefined : parseActionInput(input).pendingUserMessage;
  const pendingUserMessage =
    rawPendingUserMessage === undefined || rawPendingUserMessage === null
      ? undefined
      : parseChatMessage(rawPendingUserMessage);

  if (pendingUserMessage) {
    assertChatMessageLength(pendingUserMessage);
  }

  return createChat(viewer.id, { pendingUserMessage });
}

export async function saveChatSnapshotAction(input: {
  readonly chatId: string;
  readonly events: readonly HandleMessageStreamEvent[];
  readonly session: SessionState;
}) {
  const viewer = await requireViewer();
  const { chatId, events, session } = parseActionInput(input);

  await saveChatSnapshot({
    chatId: parseChatId(chatId),
    events: parseJsonObjectList<HandleMessageStreamEvent>(events, "events"),
    session: parseJsonObject<SessionState>(session, "session"),
    userId: viewer.id,
  });

  return { ok: true };
}

export async function markChatPendingMessageAction(input: {
  readonly chatId: string;
  readonly message: string;
}) {
  const viewer = await requireViewer();
  const { chatId, message } = parseActionInput(input);
  const pendingMessage = parseChatMessage(message);

  assertChatMessageLength(pendingMessage);

  return markChatPendingMessage({
    chatId: parseChatId(chatId),
    message: pendingMessage,
    userId: viewer.id,
  });
}

export async function clearChatPendingMessageAction(chatId: string) {
  const viewer = await requireViewer();

  await clearChatPendingMessage({
    chatId: parseChatId(chatId),
    userId: viewer.id,
  });

  return { ok: true };
}

export async function skipChatAuthorizationAction(input: {
  readonly chatId: string;
  readonly events: readonly HandleMessageStreamEvent[];
  readonly session: SessionState;
}) {
  const viewer = await requireViewer();
  const { chatId, events, session } = parseActionInput(input);

  return skipChatAuthorization({
    chatId: parseChatId(chatId),
    events: parseJsonObjectList<HandleMessageStreamEvent>(events, "events"),
    session: parseJsonObject<SessionState>(session, "session"),
    userId: viewer.id,
  });
}

export async function appendChatEventAction(input: {
  readonly chatId: string;
  readonly event: HandleMessageStreamEvent;
  readonly eventIndex: number;
}) {
  const viewer = await requireViewer();
  const { chatId, event, eventIndex } = parseActionInput(input);

  await appendChatEvent({
    chatId: parseChatId(chatId),
    event: parseJsonObject<HandleMessageStreamEvent>(event, "event"),
    eventIndex: parseEventIndex(eventIndex),
    userId: viewer.id,
  });

  return { ok: true };
}

export async function saveChatSessionStateAction(input: {
  readonly chatId: string;
  readonly session: SessionState;
}) {
  const viewer = await requireViewer();
  const { chatId, session } = parseActionInput(input);

  await saveChatSessionState({
    chatId: parseChatId(chatId),
    session: parseJsonObject<SessionState>(session, "session"),
    userId: viewer.id,
  });

  return { ok: true };
}

export async function deleteChatAction(chatId: string) {
  const viewer = await requireViewer();

  await deleteChatForUser(parseChatId(chatId), viewer.id);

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
