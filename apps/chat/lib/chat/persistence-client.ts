"use client";

import type { HandleMessageStreamEvent, SessionState } from "eve/client";
import {
  appendChatEventAction,
  clearChatPendingMessageAction,
  createChatAction,
  deleteChatAction,
  markChatPendingMessageAction,
  saveChatSessionStateAction,
  saveChatSnapshotAction,
  skipChatAuthorizationAction,
} from "@/app/actions/chat";
import {
  collectInlineAttachments,
  toPersistableChatEvent,
  toPersistableChatEvents,
} from "@/lib/chat/attachment-persistence";
import {
  hostInlineAttachments,
  settledHostedAttachmentUrls,
} from "@/lib/chat/attachment-upload";
import {
  appendLocalChatEvent,
  clearLocalChatPendingMessage,
  createLocalChat,
  deleteLocalChat,
  getLocalChat,
  listLocalChats,
  markLocalChatPendingMessage,
  saveLocalChatSession,
  saveLocalChatSnapshot,
  skipLocalChatAuthorization,
} from "@/lib/chat/local-store";
import type { StorageMode } from "@/lib/chat/types";

export function listClientChats(storageMode: StorageMode) {
  return storageMode === "browser" ? listLocalChats() : [];
}

export async function getClientChat(storageMode: StorageMode, chatId: string) {
  if (storageMode === "browser") {
    return getLocalChat(chatId);
  }

  const response = await fetch(`/api/chats/${encodeURIComponent(chatId)}`);

  if (!response.ok) {
    throw new Error(response.status === 404 ? "Chat not found." : "Failed to load chat history.");
  }

  const data = (await response.json()) as {
    readonly chat: ReturnType<typeof getLocalChat>;
  };

  return data.chat;
}

export async function createClientChat(
  storageMode: StorageMode,
  input?: { readonly pendingUserMessage?: string },
) {
  return storageMode === "browser"
    ? createLocalChat(input?.pendingUserMessage)
    : createChatAction(input);
}

export async function deleteClientChat(storageMode: StorageMode, chatId: string) {
  if (storageMode === "browser") {
    deleteLocalChat(chatId);
    return;
  }

  await deleteChatAction(chatId);
}

export async function markClientChatPendingMessage(
  storageMode: StorageMode,
  input: { readonly chatId: string; readonly message: string },
) {
  return storageMode === "browser"
    ? markLocalChatPendingMessage(input.chatId, input.message)
    : markChatPendingMessageAction(input);
}

export async function clearClientChatPendingMessage(
  storageMode: StorageMode,
  chatId: string,
) {
  if (storageMode === "browser") {
    clearLocalChatPendingMessage(chatId);
    return;
  }

  await clearChatPendingMessageAction(chatId);
}

export async function appendClientChatEvent(
  storageMode: StorageMode,
  input: {
    readonly chatId: string;
    readonly event: HandleMessageStreamEvent;
    readonly eventIndex: number;
  },
) {
  if (storageMode === "browser") {
    appendLocalChatEvent(input);
    return;
  }

  const strippedEvent = toPersistableChatEvent(input.event);

  await appendChatEventAction({ ...input, event: strippedEvent });

  if (strippedEvent === input.event) {
    return;
  }

  saveHostedAttachmentUrls(input.chatId, [input.event], input.eventIndex);
}

// Events are saved without inline data first so uploads never delay the chat;
// hosted image URLs are swapped into the saved rows once their uploads finish.
function saveHostedAttachmentUrls(
  chatId: string,
  events: readonly HandleMessageStreamEvent[],
  firstEventIndex = 0,
) {
  void hostInlineAttachments(events)
    .then((hostedUrls) =>
      Promise.all(
        events.map((event, offset) =>
          collectInlineAttachments([event]).some(({ dataUrl }) => hostedUrls.has(dataUrl))
            ? appendChatEventAction({
                chatId,
                event: toPersistableChatEvent(event, hostedUrls),
                eventIndex: firstEventIndex + offset,
              })
            : undefined,
        ),
      ),
    )
    .catch(() => {});
}

export async function saveClientChatSession(
  storageMode: StorageMode,
  input: { readonly chatId: string; readonly session: SessionState },
) {
  if (storageMode === "browser") {
    saveLocalChatSession(input.chatId, input.session);
    return;
  }

  await saveChatSessionStateAction(input);
}

export async function saveClientChatSnapshot(
  storageMode: StorageMode,
  input: {
    readonly chatId: string;
    readonly events: readonly HandleMessageStreamEvent[];
    readonly session: SessionState;
  },
) {
  if (storageMode === "browser") {
    saveLocalChatSnapshot(input);
    return;
  }

  await saveChatSnapshotAction({
    ...input,
    events: toPersistableChatEvents(
      input.events,
      await settledHostedAttachmentUrls(input.events),
    ),
  });
  saveHostedAttachmentUrls(input.chatId, input.events);
}

export async function skipClientChatAuthorization(
  storageMode: StorageMode,
  input: {
    readonly chatId: string;
    readonly events: readonly HandleMessageStreamEvent[];
    readonly session: SessionState;
  },
) {
  if (storageMode === "browser") {
    return skipLocalChatAuthorization(input);
  }

  const hostedUrls = await hostInlineAttachments(input.events);

  return skipChatAuthorizationAction({
    ...input,
    events: toPersistableChatEvents(input.events, hostedUrls),
  });
}
