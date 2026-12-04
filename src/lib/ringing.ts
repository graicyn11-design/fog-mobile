// Rings for incoming calls, like Discord: the phone's ringtone and vibration while the app is open
// (next to the call card), and a ringing call notification with Decline and Answer when it's in
// the background or swiped away. On Android the ringing is native (modules/keep-alive); elsewhere
// it falls back to vibration and an ordinary notification.

import * as Notifications from "expo-notifications";
import { AppState, Platform, Vibration } from "react-native";

import { keepAliveNative } from "./keepAlive";
import { CHANNEL_ID } from "./notify";
import { declineCall, useVoice, type IncomingCall } from "./voice";

let fallbackNote: string | null = null;

function startRing(inc: IncomingCall) {
  if (Platform.OS === "web") return;
  const inApp = AppState.currentState === "active";
  const left = Math.max(1000, inc.expiresAt - Date.now());
  if (keepAliveNative) {
    try {
      keepAliveNative.ringCall(inc.name, "Incoming call on Flackle", inc.conversationId, left, inApp);
    } catch {}
    return;
  }
  stopFallback();
  if (inApp) Vibration.vibrate([0, 900, 700], true);
  else
    Notifications.scheduleNotificationAsync({
      content: { title: inc.name, body: "Incoming call on Flackle", data: { scope: `d:${inc.conversationId}`, call: 1 }, sound: true },
      trigger: Platform.OS === "android" ? { channelId: CHANNEL_ID } : null,
    })
      .then((id) => (fallbackNote = id))
      .catch(() => {});
}

function stopFallback() {
  Vibration.cancel();
  if (fallbackNote) Notifications.dismissNotificationAsync(fallbackNote).catch(() => {});
  fallbackNote = null;
}

function stopRing() {
  if (Platform.OS === "web") return;
  if (keepAliveNative) {
    try {
      keepAliveNative.stopRing();
    } catch {}
  } else stopFallback();
}

if (Platform.OS !== "web") {
  // A new call rings; answering, declining, the caller hanging up or the ring timing out stops it.
  useVoice.subscribe((s, prev) => {
    if (s.incoming === prev.incoming) return;
    if (!s.incoming) return stopRing();
    if (s.incoming.conversationId !== prev.incoming?.conversationId) startRing(s.incoming);
  });

  // Switch between ringing in the app and the call notification as the app opens or closes.
  // (A short wait when opening, in case it was opened by tapping Answer.)
  let switchTimer: ReturnType<typeof setTimeout> | null = null;
  AppState.addEventListener("change", (st) => {
    if (st !== "active" && st !== "background") return;
    if (switchTimer) clearTimeout(switchTimer);
    switchTimer = null;
    const inc = useVoice.getState().incoming;
    if (!inc) return;
    if (st === "background") return startRing(inc);
    switchTimer = setTimeout(() => {
      switchTimer = null;
      const cur = useVoice.getState().incoming;
      if (cur && AppState.currentState === "active") startRing(cur);
    }, 700);
  });

  // Decline on the call notification.
  keepAliveNative?.addListener("onCallAction", (e) => {
    if (e?.action !== "decline" || !e.conversationId) return;
    const v = useVoice.getState();
    if (v.incoming?.conversationId === e.conversationId) v.decline();
    else declineCall(e.conversationId);
  });
}
