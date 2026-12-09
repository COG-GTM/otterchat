import { launchDarklyFlag } from "@/lib/launchdarkly-flag";

export const favoriteChats = launchDarklyFlag({
  key: "favorite-chats-gol-435",
  description: "Favorite (star) chats pinned in a Favorites section of the sidebar (GOL-435)",
});
