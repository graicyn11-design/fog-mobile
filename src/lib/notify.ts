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
import { tapIncoming, useChat } from "./store";

export const CHANNEL_ID = "messages";
export const SEEN_KEY = "flackle.bg.lastSeen.v1";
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

function describe(msg: Message, key: ScopeKey): { title: string; mentionsMe: boolean } {
  const st = useChat.getState();
  const s = parseScope(key);
  const me = st.me;
  const mentionsMe =
    /@(everyone|here)\b/i.test(msg.content) || (!!me && new RegExp(`@${me.username.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(msg.content));
  if (s?.kind === "dm") {
    const conv = st.conversations.find((c) => c.id === s.conversationId);
    const group = (conv?.members.length ?? 2) > 2;
    return { title: group ? `${msg.author.displayName} in ${conv?.name ?? "group"}` : msg.author.displayName, mentionsMe };
  }
  if (s?.kind === "channel") {
    const ch = st.channels[s.serverId]?.find((c) => c.id === s.channelId);
    const sv = st.servers.find((x) => x.id === s.serverId);
    return { title: `${msg.author.displayName} · #${ch?.name ?? "channel"}${sv ? ` · ${sv.name}` : ""}`, mentionsMe };
  }
  return { title: msg.author.displayName, mentionsMe };
}

const bodyOf = (msg: Message) =>
  (msg.content.trim() && previewOf(msg.content.trim())) || (msg.attachments.length ? (msg.attachments.some((a) => (a.contentType ?? "").startsWith("image")) ? "📷 Photo" : "📎 Attachment") : "New message");

export async function presentSystem(title: string, body: string, key: ScopeKey) {
  await Notifications.scheduleNotificationAsync({
    content: { title, body, data: { scope: key }, sound: true },
    trigger: Platform.OS === "android" ? { channelId: CHANNEL_ID } : null,
  });
}

function onIncoming(msg: Message, key: ScopeKey) {
  const s = useSettings.getState();
  if (!s.notifications) return;
  const isDm = key.startsWith("d:");
  const { title, mentionsMe } = describe(msg, key);
  if (!isDm && (s.notifyServers === "none" || (s.notifyServers === "mentions" && !mentionsMe))) return;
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

  // Remember the newest message per DM so the background check only reports newer ones, and
  // keep the app-icon badge in step with unread messages.
  let seenTimer: ReturnType<typeof setTimeout> | null = null;
  useChat.subscribe((st, prev) => {
    if (st.conversations !== prev.conversations) {
      if (seenTimer) clearTimeout(seenTimer);
      seenTimer = setTimeout(() => {
        const map: Record<string, string> = {};
        for (const c of useChat.getState().conversations) if (c.lastMessageId) map[c.id] = c.lastMessageId;
        AsyncStorage.setItem(SEEN_KEY, JSON.stringify(map)).catch(() => {});
      }, 500);
    }
    if (st.unread !== prev.unread) {
      const total = Object.values(st.unread).reduce((a, b) => a + b, 0);
      Notifications.setBadgeCountAsync(total).catch(() => {});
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
