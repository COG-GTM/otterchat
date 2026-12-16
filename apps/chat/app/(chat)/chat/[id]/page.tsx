import { Suspense } from "react";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { AgentChatRouteSync } from "@/app/_components/agent-chat-route-sync";
import { SessionChatPage } from "@/app/_components/session-chat-page";
import { ANON_SESSION_COOKIE_NAME } from "@/lib/anon-session";
import { isChatRouteNotFound } from "@/lib/chat/chat-route-access";
import { isProvisionalChatId } from "@/lib/chat/provisional-chat";
import { getChatForUser } from "@/lib/db/queries";
import { getServerViewer } from "@/lib/session";
import { getSetupStatus } from "@/lib/setup";

export default async function ChatPage({
  params,
}: {
  readonly params: Promise<{ readonly id: string }>;
}) {
  const { id: chatId } = await params;

  return (
    <SessionChatPage chatId={chatId} key={chatId}>
      <Suspense fallback={null}>
        <ExistingChat chatId={chatId} />
      </Suspense>
    </SessionChatPage>
  );
}

async function ExistingChat({
  chatId,
}: {
  readonly chatId: string;
}) {
  if (isProvisionalChatId(chatId)) {
    return <AgentChatRouteSync activeChat={null} chatId={chatId} />;
  }

  const setupStatus = await getSetupStatus();
  const viewer = await getServerViewer(setupStatus);
  const appReady = setupStatus.appReady;
  const usesDatabase = setupStatus.storageMode === "database";
  const activeChat =
    viewer && appReady && usesDatabase
      ? await getChatForUser(chatId, viewer.id)
      : null;

  const anonSessionToken = (await cookies()).get(ANON_SESSION_COOKIE_NAME)?.value;

  if (isChatRouteNotFound({ activeChat, anonSessionToken, appReady, usesDatabase, viewer })) {
    notFound();
  }

  return <AgentChatRouteSync activeChat={activeChat} chatId={chatId} />;
}
