// Checks for new DMs and pings while the app is closed. The phone decides when this runs: on
// Android about every 15 minutes at best, on iOS when the system finds a good moment (often less
// often). On Android, "Stay connected in the background" (keepAlive.ts) gives instant
// notifications instead; this check is the backup.
// Defined at module scope, as the task manager requires.

import AsyncStorage from "@react-native-async-storage/async-storage";
import * as BackgroundTask from "expo-background-task";
import * as Notifications from "expo-notifications";
import * as TaskManager from "expo-task-manager";
import { Platform } from "react-native";

import { firstPageQuery, paths } from "./flackle/endpoints";
import { previewOf } from "./flackle/gifs";
import { compareIds, listFrom, toConversation, toMessage } from "./flackle/normalize";
import { Rest } from "./flackle/rest";
import { loadSession } from "./flackle/session";
import { CHANNEL_ID, NAMES_KEY, SEEN_CHANNELS_KEY, SEEN_KEY } from "./notify";
import { useChat } from "./store";

export const BACKGROUND_TASK = "flackle-check-messages";
const MAX_CHANNEL_ALERTS = 3;

const readJson = async <T,>(key: string, fallback: T): Promise<T> => {
  try {
    return (JSON.parse((await AsyncStorage.getItem(key)) || "null") as T) ?? fallback;
  } catch {
    return fallback;
  }
};

const notify = (title: string, body: string, scope: string) =>
  Notifications.scheduleNotificationAsync({
    content: { title, body, data: { scope }, sound: true },
    trigger: Platform.OS === "android" ? { channelId: CHANNEL_ID } : null,
  });

async function checkDms(rest: Rest, preview: boolean) {
  const { json } = await rest.discover("conversations");
  const convs = listFrom(json, "conversations", "dms", "channels").map((c) => toConversation(c));
  const seen = await readJson<Record<string, string>>(SEEN_KEY, {});
  const firstRun = !Object.keys(seen).length;
  for (const c of convs) {
    if (!c.lastMessageId) continue;
    const before = seen[c.id];
    const newer = !before || compareIds(c.lastMessageId, before) > 0;
    // Only chats Flackle still counts as unread: anything read on another device stays quiet.
    if (!firstRun && newer && (c.unreadCount ?? 0) > 0 && !c.muted) {
      const body = !preview ? "New message" : (c.lastMessagePreview && previewOf(c.lastMessagePreview)) || "New message";
      const title = c.unreadCount && c.unreadCount > 1 ? `${c.name} (${c.unreadCount})` : c.name;
      await notify(title, body, `d:${c.id}`);
    }
    seen[c.id] = c.lastMessageId;
  }
  await AsyncStorage.setItem(SEEN_KEY, JSON.stringify(seen));
}

async function checkChannels(rest: Rest, level: "all" | "mentions" | "none", preview: boolean) {
  if (level === "none") return;
  const json = await rest.request(paths.unreadSummary);
  const now = listFrom(json, "channels", "unread_channels").filter((c) => c?.server_id != null && c?.channel_id != null);
  const seen = await readJson<Record<string, { unread: number; mentions: number }> | null>(SEEN_CHANNELS_KEY, null);
  const names = await readJson<Record<string, string>>(NAMES_KEY, {});
  const next: Record<string, { unread: number; mentions: number }> = {};
  let alerts = 0;
  for (const c of now) {
    const sid = String(c.server_id), cid = String(c.channel_id), key = `c:${sid}:${cid}`;
    const cur = { unread: Number(c.unread_count ?? 0) || 0, mentions: Number(c.mention_count ?? 0) || 0 };
    next[key] = cur;
    if (!seen) continue; // first look: just remember the counts
    const was = seen[key] ?? { unread: 0, mentions: 0 };
    const pinged = cur.mentions > was.mentions;
    if (!pinged && !(level === "all" && cur.unread > was.unread)) continue;
    if (alerts >= MAX_CHANNEL_ALERTS) continue;
    alerts++;
    const where = `#${names[key] ?? "channel"}${names[`s:${sid}`] ? ` · ${names[`s:${sid}`]}` : ""}`;
    let body = pinged ? "You were mentioned" : "New messages";
    if (preview) {
      try {
        const page = await rest.request(paths.channelMessages(sid, cid) + firstPageQuery(5));
        const msgs = listFrom(page, "messages").filter((m) => !m.is_deleted).map((m) => toMessage(m, key));
        msgs.sort((a, b) => compareIds(a.id, b.id));
        const last = msgs[msgs.length - 1];
        if (last) body = `${last.author.displayName}: ${previewOf(last.content) || "sent an attachment"}`;
      } catch {}
    }
    await notify(pinged ? `${cur.mentions > 1 ? `${cur.mentions} pings` : "Ping"} in ${where}` : where, body, key);
  }
  await AsyncStorage.setItem(SEEN_CHANNELS_KEY, JSON.stringify(next));
}

if (Platform.OS !== "web") {
  TaskManager.defineTask(BACKGROUND_TASK, async () => {
    try {
      if ((await AsyncStorage.getItem("flackle.mode.v1")) !== "live") return BackgroundTask.BackgroundTaskResult.Success;
      const settings = (await readJson<any>("flackle.settings.v1", {}))?.state ?? {};
      if (settings.notifications === false) return BackgroundTask.BackgroundTaskResult.Success;
      // The app is still running and connected: the live connection already notified.
      const live = useChat.getState();
      if (live.connection === "open" && live.readSynced) return BackgroundTask.BackgroundTaskResult.Success;
      const session = await loadSession();
      if (!session) return BackgroundTask.BackgroundTaskResult.Success;
      const rest = new Rest(session);
      const preview = settings.notifyPreview !== false;
      await checkDms(rest, preview).catch(() => {});
      await checkChannels(rest, settings.notifyServers ?? "mentions", preview).catch(() => {});
      return BackgroundTask.BackgroundTaskResult.Success;
    } catch {
      return BackgroundTask.BackgroundTaskResult.Failed;
    }
  });
}

export async function setBackgroundCheck(on: boolean) {
  if (Platform.OS === "web") return;
  try {
    const registered = await TaskManager.isTaskRegisteredAsync(BACKGROUND_TASK);
    if (on && !registered) await BackgroundTask.registerTaskAsync(BACKGROUND_TASK, { minimumInterval: 15 });
    if (!on && registered) await BackgroundTask.unregisterTaskAsync(BACKGROUND_TASK);
  } catch {}
}
