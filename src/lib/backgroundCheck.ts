// Checks for new DMs while the app is closed. The phone decides when this runs: on Android about
// every 15 minutes at best, on iOS when the system finds a good moment (often less often).
// Defined at module scope, as the task manager requires.

import AsyncStorage from "@react-native-async-storage/async-storage";
import * as BackgroundTask from "expo-background-task";
import * as Notifications from "expo-notifications";
import * as TaskManager from "expo-task-manager";
import { Platform } from "react-native";

import { previewOf } from "./flackle/gifs";
import { compareIds, listFrom, toConversation } from "./flackle/normalize";
import { Rest } from "./flackle/rest";
import { loadSession } from "./flackle/session";
import { CHANNEL_ID, SEEN_KEY } from "./notify";

export const BACKGROUND_TASK = "flackle-check-messages";

if (Platform.OS !== "web") {
  TaskManager.defineTask(BACKGROUND_TASK, async () => {
    try {
      if ((await AsyncStorage.getItem("flackle.mode.v1")) !== "live") return BackgroundTask.BackgroundTaskResult.Success;
      const settings = JSON.parse((await AsyncStorage.getItem("flackle.settings.v1")) || "{}")?.state ?? {};
      if (settings.notifications === false) return BackgroundTask.BackgroundTaskResult.Success;
      const session = await loadSession();
      if (!session) return BackgroundTask.BackgroundTaskResult.Success;

      const { json } = await new Rest(session).discover("conversations");
      const convs = listFrom(json, "conversations", "dms", "channels").map((c) => toConversation(c));
      const seen: Record<string, string> = JSON.parse((await AsyncStorage.getItem(SEEN_KEY)) || "{}");
      const firstRun = !Object.keys(seen).length;
      for (const c of convs) {
        if (!c.lastMessageId) continue;
        const before = seen[c.id];
        if (!firstRun && (!before || compareIds(c.lastMessageId, before) > 0)) {
          const body = settings.notifyPreview === false ? "New message" : (c.lastMessagePreview && previewOf(c.lastMessagePreview)) || "New message";
          await Notifications.scheduleNotificationAsync({
            content: { title: c.name, body, data: { scope: `d:${c.id}` }, sound: true },
            trigger: Platform.OS === "android" ? { channelId: CHANNEL_ID } : null,
          });
        }
        seen[c.id] = c.lastMessageId;
      }
      await AsyncStorage.setItem(SEEN_KEY, JSON.stringify(seen));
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
