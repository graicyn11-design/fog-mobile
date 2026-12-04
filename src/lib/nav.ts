import { router } from "expo-router";
import { create } from "zustand";

import { parseScope, type Id, type Scope, type ScopeKey } from "./flackle/types";

/** A message to scroll to once its chat is open (from search, pins or the inbox). */
export const useJump = create<{ target: { key: ScopeKey; id: Id } | null }>()(() => ({ target: null }));

/** Opens a chat from anywhere (notifications, banners, search), optionally at one message. */
export function openScope(key: ScopeKey, messageId?: Id) {
  const s = parseScope(key);
  if (!s) return;
  useJump.setState({ target: messageId ? { key, id: messageId } : null });
  if (s.kind === "dm") router.push({ pathname: "/dm/[id]", params: { id: s.conversationId } });
  else router.push({ pathname: "/channel/[serverId]/[channelId]", params: { serverId: s.serverId, channelId: s.channelId } });
}

/** The header buttons' screens for a chat. */
export const openPins = (key: ScopeKey, title: string) => router.push({ pathname: "/pins", params: { scope: key, title } });
export const openSearch = (key: ScopeKey, title: string) => router.push({ pathname: "/search", params: { scope: key, title } });

/** A link to a message on flackle.com, like Flackle's "Copy message link". */
export const messageLink = (scope: Scope, id: Id) =>
  scope.kind === "dm"
    ? `https://flackle.com/app/conversations/${scope.conversationId}#message-${id}`
    : `https://flackle.com/app/channels/${scope.serverId}/${scope.channelId}#message-${id}`;
