import { router } from "expo-router";

import { parseScope, type ScopeKey } from "./flackle/types";

/** Opens a chat from anywhere (notifications, banners). */
export function openScope(key: ScopeKey) {
  const s = parseScope(key);
  if (!s) return;
  if (s.kind === "dm") router.push({ pathname: "/dm/[id]", params: { id: s.conversationId } });
  else router.push({ pathname: "/channel/[serverId]/[channelId]", params: { serverId: s.serverId, channelId: s.channelId } });
}
