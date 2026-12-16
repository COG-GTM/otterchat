import { launchDarklyFlag } from "@/lib/launchdarkly-flag";

export const favoriteChats = launchDarklyFlag({
  key: "favorite-chats-gol-449",
  description: "Favorite (star) chats pinned above Recents in the sidebar (GOL-449)",
});
