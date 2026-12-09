import type { StorageMode } from "@/lib/chat/types";

export function canFavoriteChats({
  favoritesEnabled,
  signedIn,
  storageMode,
}: {
  readonly favoritesEnabled: boolean;
  readonly signedIn: boolean;
  readonly storageMode: StorageMode;
}) {
  return favoritesEnabled && signedIn && storageMode === "database";
}
