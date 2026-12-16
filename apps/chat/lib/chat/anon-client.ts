"use client";

const ANON_CHAT_STORAGE_KEY = "eve-chat-template:anon-chat-id";
const ANON_CLAIM_SEARCH_PARAM = "claim";

export const ANON_LIMIT_REACHED_REASON =
  "You've used your free session. Sign in to start a new one.";

export function getStoredAnonChatId() {
  try {
    return localStorage.getItem(ANON_CHAT_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function storeAnonChatId(chatId: string) {
  try {
    localStorage.setItem(ANON_CHAT_STORAGE_KEY, chatId);
  } catch {}
}

export function clearStoredAnonChatId() {
  try {
    localStorage.removeItem(ANON_CHAT_STORAGE_KEY);
  } catch {}
}

// Signing in must not reload /chat/<anonChatId>: the signed-in server render
// calls notFound() for that browser-only id inside a streamed Suspense boundary,
// which hydrates as React error #419. Land on home and let the claim redirect.
export function getSignInCallbackPath(pathname: string, anonChatId: string | null) {
  if (anonChatId && pathname === `/chat/${anonChatId}`) {
    return `/?${ANON_CLAIM_SEARCH_PARAM}=${encodeURIComponent(anonChatId)}`;
  }

  return pathname || "/";
}

export function isAnonChatClaimLocation(
  location: Pick<Location, "pathname" | "search">,
  anonChatId: string,
) {
  return (
    location.pathname === `/chat/${anonChatId}` ||
    (location.pathname === "/" &&
      new URLSearchParams(location.search).get(ANON_CLAIM_SEARCH_PARAM) === anonChatId)
  );
}
