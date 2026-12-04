// Notifications.
//  - While the app is open: a banner inside the app for chats you're not looking at.
//  - While the app is in the background and still connected: a system notification.
//  - While the app is closed: a background check every ~15 minutes (backgroundCheck.ts), and real
//    push if Flackle's server supports it (registerPush, and docs/PUSH.md for Flackle's owners).

import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants from "expo-constants";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import { AppState, Platform } from "react-native";
import { create } from "zustand";

import { previewOf } from "./flackle/gifs";
import type { Rest } from "./flackle/rest";
import { HttpError } from "./flackle/rest";
import { parseScope, type Message, type ScopeKey } from "./flackle/types";
import { useSettings } from "./settings";
import { useChannelPrefs } from "./extras";
import { mentionsMe, tapIncoming, useChat } from "./store";

export const CHANNEL_ID = "messages";
/** Newest message id per DM that the phone already knows about (the background check skips these). */
export const SEEN_KEY = "flackle.bg.lastSeen.v1";
/** Unread and ping counts per server channel at the last look, for the background check. */
export const SEEN_CHANNELS_KEY = "flackle.bg.channels.v1";
/** Server and channel names, so background notifications can say where a ping was. */
export const NAMES_KEY = "flackle.bg.names.v1";
const PUSH_PATHS = ["/api/push/register", "/api/push/subscribe", "/api/devices", "/api/notifications/devices", "/api/users/me/devices"];

// ---------- in-app banner ----------

export interface BannerData {
  key: ScopeKey;
  title: string;
  body: string;
  avatarName: string;
  avatarUrl?: string;
}

interface BannerStore {
  banner: BannerData | null;
  seq: number;
  show(b: BannerData): void;
  hide(): void;
}

let bannerTimer: ReturnType<typeof setTimeout> | null = null;
export const useBanner = create<BannerStore>()((set) => ({
  banner: null,
  seq: 0,
  show(b) {
    if (bannerTimer) clearTimeout(bannerTimer);
    set((s) => ({ banner: b, seq: s.seq + 1 }));
    bannerTimer = setTimeout(() => set({ banner: null }), 3800);
  },
  hide() {
    set({ banner: null });
  },
}));

// ---------- status for Diagnostics ----------

export const useNotifyStatus = create<{ permission: string; push: string; set(p: Partial<{ permission: string; push: string }>): void }>()((set) => ({
  permission: "unknown",
  push: "not tried",
  set: (p) => set(p),
}));

// ---------- helpers ----------

function describe(msg: Message, key: ScopeKey): { title: string; mentionsMe: boolean; muted: boolean } {
  const st = useChat.getState();
  const s = parseScope(key);
  const pinged = mentionsMe(msg, st.me);
  if (s?.kind === "dm") {
    const conv = st.conversations.find((c) => c.id === s.conversationId);
    const group = (conv?.members.length ?? 2) > 2;
    return { title: group ? `${msg.author.displayName} in ${conv?.name ?? "group"}` : msg.author.displayName, mentionsMe: pinged, muted: !!conv?.muted };
  }
  if (s?.kind === "channel") {
    const ch = st.channels[s.serverId]?.find((c) => c.id === s.channelId);
    const sv = st.servers.find((x) => x.id === s.serverId);
    return { title: `${msg.author.displayName} · #${ch?.name ?? "channel"}${sv ? ` · ${sv.name}` : ""}`, mentionsMe: pinged, muted: false };
  }
  return { title: msg.author.displayName, mentionsMe: pinged, muted: false };
}

const bodyOf = (msg: Message) =>
  (msg.content.trim() && previewOf(msg.content.trim())) || (msg.attachments.length ? (msg.attachments.some((a) => (a.contentType ?? "").startsWith("image")) ? "📷 Photo" : "📎 Attachment") : "New message");

export async function presentSystem(title: string, body: string, key: ScopeKey) {
  await Notifications.scheduleNotificationAsync({
    content: { title, body, data: { scope: key }, sound: true },
    trigger: Platform.OS === "android" ? { channelId: CHANNEL_ID } : null,
  });
}

/** Removes notifications (from the notification shade) for chats that have been read. */
export async function dismissRead(isRead: (key: ScopeKey) => boolean) {
  if (Platform.OS === "web") return;
  const shown = await Notifications.getPresentedNotificationsAsync().catch(() => []);
  for (const n of shown) {
    const key = (n.request.content.data as any)?.scope;
    if (typeof key === "string" && isRead(key as ScopeKey)) await Notifications.dismissNotificationAsync(n.request.identifier).catch(() => {});
  }
}

/** App-icon badge: unread DMs plus pings in servers (like Discord's red badge). */
export function badgeCount(): number {
  const st = useChat.getState();
  let n = 0;
  for (const [k, v] of Object.entries(st.unread)) if (k.startsWith("d:") && !st.conversations.find((c) => `d:${c.id}` === k)?.muted) n += v;
  for (const v of Object.values(st.mentions)) n += v;
  return n;
}

function onIncoming(msg: Message, key: ScopeKey) {
  const s = useSettings.getState();
  if (!s.notifications) return;
  const isDm = key.startsWith("d:");
  const { title, mentionsMe: pinged, muted } = describe(msg, key);
  if (muted) return; // muted on Flackle
  // A server muted, or set to "nothing" / "only @mentions", on Flackle.
  const ps = parseScope(key);
  let forceAll = false;
  if (ps?.kind === "channel") {
    const pref = useChat.getState().serverPrefs[ps.serverId];
    const chan = useChannelPrefs.getState().byKey[key];
    if (pref?.mutedUntil && pref.mutedUntil > Date.now()) return;
    if (chan?.mutedUntil && chan.mutedUntil > Date.now()) return;
    // A channel's own setting wins over the server's ("default" follows the server).
    const level = chan?.level && chan.level !== "default" ? chan.level : pref?.level;
    if (level === "nothing") return;
    if (level === "mentions" && !pinged) return;
    // Explicitly "all messages" on Flackle: notify even if the app is set to mentions only.
    if (level === "all") forceAll = true;
  }
  if (!isDm && (s.notifyServers === "none" || (s.notifyServers === "mentions" && !pinged && !forceAll))) return;
  const body = s.notifyPreview ? bodyOf(msg) : "New message";
  if (AppState.currentState === "active") {
    if (useChat.getState().activeScope === key || !s.inAppBanners) return;
    useBanner.getState().show({ key, title, body, avatarName: msg.author.displayName, avatarUrl: msg.author.avatarUrl });
    return;
  }
  if (Platform.OS !== "web") presentSystem(title, body, key).catch(() => {});
}

// ---------- setup ----------

let initialised = false;

export function initNotifications() {
  if (initialised) return;
  initialised = true;
  tapIncoming.add(onIncoming); // in-app banners work everywhere, including the web preview
  if (Platform.OS === "web") return;
  Notifications.setNotificationHandler({
    handleNotification: async () => {
      const active = AppState.currentState === "active";
      return { shouldShowBanner: !active, shouldShowList: true, shouldPlaySound: !active, shouldSetBadge: true };
    },
  });
  if (Platform.OS === "android") {
    Notifications.setNotificationChannelAsync(CHANNEL_ID, {
      name: "Messages",
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 180, 120, 180],
      lightColor: "#8ea2ff",
    }).catch(() => {});
  }

  // Remember what the phone already knows about so the background check only reports newer
  // messages, keep the app-icon badge in step, and clear notifications for chats once they've
  // been read (here or on another device).
  let seenTimer: ReturnType<typeof setTimeout> | null = null;
  let readTimer: ReturnType<typeof setTimeout> | null = null;
  let namesTimer: ReturnType<typeof setTimeout> | null = null;
  useChat.subscribe((st, prev) => {
    const countsChanged = st.unread !== prev.unread || st.mentions !== prev.mentions;
    if (st.conversations !== prev.conversations || (st.readSynced && (countsChanged || !prev.readSynced))) {
      if (seenTimer) clearTimeout(seenTimer);
      seenTimer = setTimeout(() => {
        const cur = useChat.getState();
        const map: Record<string, string> = {};
        for (const c of cur.conversations) if (c.lastMessageId) map[c.id] = c.lastMessageId;
        AsyncStorage.setItem(SEEN_KEY, JSON.stringify(map)).catch(() => {});
        if (cur.readSynced) {
          const chans: Record<string, { unread: number; mentions: number }> = {};
          for (const [k, v] of Object.entries(cur.unread)) if (k.startsWith("c:") && v > 0) chans[k] = { unread: v, mentions: 0 };
          for (const [k, v] of Object.entries(cur.mentions)) if (v > 0) chans[k] = { unread: chans[k]?.unread ?? v, mentions: v };
          AsyncStorage.setItem(SEEN_CHANNELS_KEY, JSON.stringify(chans)).catch(() => {});
        }
      }, 500);
    }
    if (countsChanged || st.conversations !== prev.conversations) Notifications.setBadgeCountAsync(badgeCount()).catch(() => {});
    if (st.readSynced && (countsChanged || !prev.readSynced)) {
      if (readTimer) clearTimeout(readTimer);
      readTimer = setTimeout(() => {
        const cur = useChat.getState();
        dismissRead((k) => !(cur.unread[k] > 0) && !(cur.mentions[k] > 0)).catch(() => {});
      }, 400);
    }
    if (st.servers !== prev.servers || st.channels !== prev.channels) {
      if (namesTimer) clearTimeout(namesTimer);
      namesTimer = setTimeout(() => {
        const cur = useChat.getState();
        const names: Record<string, string> = {};
        for (const sv of cur.servers) names[`s:${sv.id}`] = sv.name;
        for (const [sid, list] of Object.entries(cur.channels)) for (const c of list) names[`c:${sid}:${c.id}`] = c.name;
        AsyncStorage.setItem(NAMES_KEY, JSON.stringify(names)).catch(() => {});
      }, 1000);
    }
  });
}

/** Asks once (the OS only shows the prompt once anyway). Returns whether notifications are allowed. */
export async function ensurePermission(): Promise<boolean> {
  if (Platform.OS === "web") return false;
  const cur = await Notifications.getPermissionsAsync();
  let granted = cur.granted || cur.ios?.status === Notifications.IosAuthorizationStatus.PROVISIONAL;
  if (!granted && cur.canAskAgain) {
    const req = await Notifications.requestPermissionsAsync({ ios: { allowAlert: true, allowBadge: true, allowSound: true } });
    granted = req.granted;
  }
  useNotifyStatus.getState().set({ permission: granted ? "allowed" : "off" });
  return granted;
}

/**
 * Real push needs Flackle's server to send it. This gets an Expo push token (needs a full app
 * build with an EAS project id) and offers it to the likely Flackle endpoints.
 */
export async function registerPush(rest: Rest): Promise<void> {
  const set = useNotifyStatus.getState().set;
  if (Platform.OS === "web" || !Device.isDevice) return set({ push: "needs a real phone" });
  const projectId = (Constants.expoConfig?.extra as any)?.eas?.projectId ?? (Constants as any).easConfig?.projectId;
  if (!projectId) return set({ push: "needs a full app build (run eas init)" });
  let token: string;
  try {
    token = (await Notifications.getExpoPushTokenAsync({ projectId })).data;
  } catch (e) {
    return set({ push: `no push token (${e instanceof Error ? e.message : "error"})` });
  }
  const body = JSON.stringify({ token, platform: Platform.OS, provider: "expo", app: "flackle-mobile" });
  for (const path of PUSH_PATHS) {
    try {
      await rest.request(path, { method: "POST", body });
      return set({ push: `registered with Flackle at ${path}` });
    } catch (e) {
      if (e instanceof HttpError && [404, 405].includes(e.status)) continue;
      return set({ push: `Flackle refused the token (${e instanceof Error ? e.message.slice(0, 80) : "error"})` });
    }
  }
  set({ push: "Flackle has no push endpoint yet (see docs/PUSH.md)" });
}
