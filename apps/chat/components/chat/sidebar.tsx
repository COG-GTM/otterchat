"use client";

import {
  ArrowRightIcon,
  EllipsisIcon,
  PanelLeftIcon,
  PlusIcon,
  StarIcon,
  Trash2Icon,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import {
  AuthDisplayLoggedIn,
  AuthDisplayLoggedOut,
} from "@/components/auth/auth-display";
import { UserMenu } from "@/components/auth/user-menu";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { ChatListItem, SetupStatus, Viewer } from "@/lib/chat/types";
import { cn } from "@/lib/utils";

const activeRowClass = "bg-primary/20 font-medium text-foreground hover:bg-primary/25";
const inactiveRowClass = "text-muted-foreground hover:bg-muted/50 hover:text-foreground";
// Touch screens have no hover to reveal row actions, so show them as 44px targets (Apple HIG).
const touchRowActionClass = "pointer-coarse:size-11 pointer-coarse:opacity-100";

export function ChatSidebar({
  activeChatId,
  className,
  chats,
  favoritesEnabled = false,
  hasMoreChats = false,
  isLoadingChats = false,
  isLoadingMore = false,
  newSessionDisabledReason,
  onDeleteChat,
  onLoadMoreChats,
  onNavigate,
  onNewChat,
  onSignIn,
  onToggleFavorite,
  onToggleSidebar,
  setupStatus,
  viewer,
}: {
  readonly activeChatId: string | null;
  readonly className?: string;
  readonly chats: readonly ChatListItem[];
  readonly favoritesEnabled?: boolean;
  readonly hasMoreChats?: boolean;
  readonly isLoadingChats?: boolean;
  readonly isLoadingMore?: boolean;
  readonly newSessionDisabledReason?: string;
  readonly onDeleteChat: (chatId: string) => void | Promise<void>;
  readonly onLoadMoreChats?: () => void | Promise<void>;
  readonly onNavigate?: (chatId?: string | null) => void;
  readonly onNewChat: () => void;
  readonly onSignIn?: () => void;
  readonly onToggleFavorite?: (chatId: string, favorited: boolean) => void | Promise<void>;
  readonly onToggleSidebar?: () => void;
  readonly setupStatus: SetupStatus;
  readonly viewer: Viewer | null;
}) {
  const authDisabled = !setupStatus.appReady;
  const newSessionActive = activeChatId === null;
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const favoriteChats = favoritesEnabled ? chats.filter((chat) => chat.favorited) : [];
  const recentChats = favoritesEnabled
    ? chats
        .filter((chat) => !chat.favorited)
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    : chats;
  const renderChatRow = (chat: ChatListItem) => (
    <ChatSidebarRow
      active={activeChatId === chat.id}
      chat={chat}
      key={chat.id}
      onDeleteChat={onDeleteChat}
      onNavigate={onNavigate}
      onToggleFavorite={
        favoritesEnabled
          ? (favorited) => {
              if (!viewer) {
                // DEMO BUG (intentional): favorite icon renders for signed-out users but clicking it is a no-op (favorites require a user)
                return;
              }

              void onToggleFavorite?.(chat.id, favorited);
            }
          : undefined
      }
    />
  );

  useEffect(() => {
    const sentinel = sentinelRef.current;

    if (!sentinel || !hasMoreChats || !onLoadMoreChats) {
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && !isLoadingMore) {
          void onLoadMoreChats();
        }
      },
      { threshold: 0.1 },
    );

    observer.observe(sentinel);

    return () => observer.disconnect();
  }, [hasMoreChats, isLoadingMore, onLoadMoreChats]);

  return (
    <aside
      className={cn(
        "flex h-full w-64 shrink-0 flex-col border-r border-border bg-background",
        className,
      )}
    >
      <div className="flex flex-col gap-1 px-2 pt-[calc(env(safe-area-inset-top)+0.5rem)] pb-2">
        <div className="flex items-center justify-between">
          <button
            aria-label="New session"
            className="flex h-8 items-center gap-2 rounded-[8px] px-1.5 transition-colors hover:bg-muted/60"
            onClick={() => {
              onNewChat();
              onNavigate?.(null);
            }}
            type="button"
          >
            <img
              alt=""
              className="size-5 select-none"
              draggable={false}
              src="/logo.svg"
            />
            <span className="text-[13px] font-semibold text-foreground">otterchat</span>
          </button>
          {onToggleSidebar ? (
            <Button
              aria-label="Close sidebar"
              className="text-muted-foreground/55 hover:text-muted-foreground"
              onClick={onToggleSidebar}
              size="icon-sm"
              type="button"
              variant="ghost"
            >
              <PanelLeftIcon className="size-4" />
            </Button>
          ) : null}
        </div>
        {newSessionDisabledReason ? (
          <Tooltip>
            <TooltipTrigger asChild>
              <div aria-label={newSessionDisabledReason} tabIndex={0}>
                <button
                  className="flex h-8 w-full cursor-not-allowed items-center gap-2 rounded-[8px] bg-primary/10 px-2 text-left text-xs font-medium text-primary/50"
                  disabled
                  type="button"
                >
                  <PlusIcon className="size-4" />
                  New session
                </button>
              </div>
            </TooltipTrigger>
            <TooltipContent side="right">{newSessionDisabledReason}</TooltipContent>
          </Tooltip>
        ) : (
          <button
            className={cn(
              "flex h-8 items-center gap-2 rounded-[8px] px-2 text-left text-xs font-medium text-primary transition-colors",
              newSessionActive ? "bg-primary/20 hover:bg-primary/25" : "bg-primary/10 hover:bg-primary/20",
            )}
            onClick={() => {
              onNewChat();
              onNavigate?.(null);
            }}
            type="button"
          >
            <PlusIcon className="size-4" />
            New session
          </button>
        )}
      </div>

      <div className="flex-1 overflow-y-auto px-2 py-2">
        {favoriteChats.length ? (
          <div className="mb-2">
            <p className="px-2 pt-1 pb-1.5 text-[11px] font-medium text-muted-foreground/80">
              Favorites
            </p>
            {favoriteChats.map(renderChatRow)}
          </div>
        ) : null}
        {recentChats.length ? (
          <div>
            <p className="px-2 pt-1 pb-1.5 text-[11px] font-medium text-muted-foreground/80">
              Recents
            </p>
            {recentChats.map(renderChatRow)}
          </div>
        ) : null}
        {hasMoreChats ? (
          <div ref={sentinelRef} className="px-2 py-2">
            {isLoadingMore ? (
              <p className="text-xs text-muted-foreground">Loading more...</p>
            ) : (
              <button
                className="text-xs text-muted-foreground transition-colors hover:text-foreground"
                onClick={() => void onLoadMoreChats?.()}
                type="button"
              >
                Load more
              </button>
            )}
          </div>
        ) : null}
      </div>

      <div className="border-t border-border px-2 pt-3 pb-[calc(env(safe-area-inset-bottom)+0.75rem)]">
        {viewer ? (
          <UserMenu authMode={setupStatus.authMode} viewer={viewer} />
        ) : isLoadingChats ? (
          <>
            <AuthDisplayLoggedIn>
              <div className="h-8 rounded-md bg-muted/25" />
            </AuthDisplayLoggedIn>
            <AuthDisplayLoggedOut>
              <SidebarSignInButton
                authDisabled={false}
                onNavigate={onNavigate}
                onSignIn={onSignIn}
              />
            </AuthDisplayLoggedOut>
          </>
        ) : (
          <SidebarSignInButton
            authDisabled={authDisabled}
            onNavigate={onNavigate}
            onSignIn={onSignIn}
          />
        )}
      </div>
    </aside>
  );
}

function ChatSidebarRow({
  active,
  chat,
  onDeleteChat,
  onNavigate,
  onToggleFavorite,
}: {
  readonly active: boolean;
  readonly chat: ChatListItem;
  readonly onDeleteChat: (chatId: string) => void | Promise<void>;
  readonly onNavigate?: (chatId?: string | null) => void;
  readonly onToggleFavorite?: (favorited: boolean) => void;
}) {
  const favorited = chat.favorited === true;
  const [actionsOpen, setActionsOpen] = useState(false);
  const touchPressRef = useRef(false);

  return (
    <div
      className={cn(
        "group/session relative mb-0.5 rounded-[8px] transition-colors",
        active ? activeRowClass : inactiveRowClass,
      )}
    >
      <Link
        className={cn(
          "flex h-8 min-w-0 items-center px-2 text-xs",
          onToggleFavorite
            ? "pr-14 pointer-coarse:h-11 pointer-coarse:pr-24 pointer-coarse:text-sm"
            : "pr-8",
        )}
        href={`/chat/${chat.id}`}
        onClick={() => onNavigate?.(chat.id)}
      >
        <span className="block truncate">{chat.title}</span>
        <span className="sr-only">Updated {formatHistoryTime(chat.updatedAt)}</span>
      </Link>
      {onToggleFavorite ? (
        <Button
          aria-label={favorited ? "Unfavorite chat" : "Favorite chat"}
          aria-pressed={favorited}
          className={cn(
            "absolute top-1/2 right-7 -translate-y-1/2 rounded-full transition-opacity hover:bg-muted focus-visible:opacity-100",
            touchRowActionClass,
            "pointer-coarse:right-11",
            favorited
              ? "text-amber-500 opacity-100"
              : "text-muted-foreground opacity-0 group-hover/session:opacity-100 [@media(hover:none)]:opacity-100",
          )}
          onClick={() => onToggleFavorite(!favorited)}
          size="icon-xs"
          type="button"
          variant="ghost"
        >
          <StarIcon
            className={cn("size-3.5 pointer-coarse:size-4", favorited && "fill-current")}
          />
        </Button>
      ) : null}
      <DropdownMenu onOpenChange={setActionsOpen} open={actionsOpen}>
        <DropdownMenuTrigger
          asChild
          // Radix opens menus on pointerdown, so a scroll swipe starting on the trigger would
          // open it and lock scrolling; on touch, open on click (a completed tap) instead.
          onClick={() => {
            if (touchPressRef.current) {
              touchPressRef.current = false;
              setActionsOpen((open) => !open);
            }
          }}
          onPointerDown={(event) => {
            touchPressRef.current = Boolean(onToggleFavorite) && event.pointerType !== "mouse";
            if (touchPressRef.current) {
              event.preventDefault();
            }
          }}
        >
          <Button
            aria-label="Chat actions"
            className={cn(
              "absolute top-1/2 right-1 -translate-y-1/2 rounded-full border border-border/60 bg-background opacity-0 shadow-xs transition-opacity hover:bg-muted group-hover/session:opacity-100 focus-visible:opacity-100 data-[state=open]:opacity-100",
              onToggleFavorite && [
                touchRowActionClass,
                "pointer-coarse:right-0 pointer-coarse:border-0 pointer-coarse:bg-transparent pointer-coarse:text-muted-foreground pointer-coarse:shadow-none",
              ],
            )}
            size="icon-xs"
            type="button"
            variant="ghost"
          >
            <EllipsisIcon className={cn("size-3.5", onToggleFavorite && "pointer-coarse:size-4")} />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" sideOffset={2}>
          <DropdownMenuItem
            onSelect={(event) => {
              event.preventDefault();
              void onDeleteChat(chat.id);
            }}
            variant="destructive"
          >
            <Trash2Icon className="size-4" />
            Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

function SidebarSignInButton({
  authDisabled,
  onNavigate,
  onSignIn,
}: {
  readonly authDisabled: boolean;
  readonly onNavigate?: (chatId?: string | null) => void;
  readonly onSignIn?: () => void;
}) {
  return (
    <button
      className="flex h-8 w-full items-center justify-between rounded-md px-2 text-xs text-muted-foreground transition-colors hover:bg-muted/50 hover:text-foreground disabled:cursor-not-allowed disabled:opacity-50"
      disabled={authDisabled}
      onClick={() => {
        onSignIn?.();
        onNavigate?.();
      }}
      type="button"
    >
      <span className="min-w-0">Log in</span>
      <ArrowRightIcon className="size-3.5" />
    </button>
  );
}

function formatHistoryTime(value: string) {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}
