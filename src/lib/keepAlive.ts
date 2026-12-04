// "Stay connected in the background" (Android).
//
// Android freezes apps soon after they leave the screen, which cuts Flackle's live connection, so
// messages wouldn't notify until the 15-minute background check. The KeepAlive native module
// (modules/keep-alive) runs a foreground service with a quiet "Connected" notification, which
// keeps the app awake enough for the connection to stay up, plus a headless JS task so React
// Native keeps its timers (heartbeat, reconnects) running while the app isn't on screen.
//
// Android only lets an app start this while it's on screen, so it's (re)started whenever the
// app comes to the front.

import { requireOptionalNativeModule } from "expo";
import { AppRegistry, AppState, Platform } from "react-native";
import { create } from "zustand";

import { useSettings } from "./settings";

interface KeepAliveModule {
  start(title: string, text: string): boolean;
  stop(): boolean;
  isRunning(): boolean;
  /** Rings for an incoming call: in the app (inApp) or as a call notification with Answer/Decline. */
  ringCall(title: string, text: string, conversationId: string, timeoutMs: number, inApp: boolean): boolean;
  stopRing(): boolean;
  addListener(event: "onCallAction", fn: (e: { action: string; conversationId: string }) => void): { remove(): void };
  addListener(event: "onScreenShare", fn: (e: { state: string }) => void): { remove(): void };
  /** Remembers whether the connection should come back by itself (after Android closes the app or a restart). */
  setWanted(on: boolean): boolean;
  /** Keeps JS timers running in the background (without starting the service). */
  startTask(): boolean;
  /** Asks to share the screen; resolves with where the call page reads the frames. */
  startScreenShare(): Promise<{ url: string; width: number; height: number; fps: number }>;
  stopScreenShare(): boolean;
  isScreenSharing(): boolean;
  /** Where the call page reads frames while sharing is on, or null. */
  screenInfo(): { url: string; width: number; height: number; fps: number } | null;
  /** Keeps the call page's process from being closed while you're in other apps. */
  boostWebViews(): boolean;
  /** Opens Android's settings for the background-connection notification (to switch it off). */
  openConnectionNotificationSettings(): boolean;
  /** Where call sound plays: "auto", "speaker", "earpiece", "bluetooth" or "wired". */
  setAudioRoute(route: string): boolean;
  audioRoutes(): string[];
}

const native = Platform.OS === "android" ? requireOptionalNativeModule<KeepAliveModule>("KeepAlive") : null;

/** The Android module (also used for call ringing), or null. */
export const keepAliveNative = native;
const TASK = "FlackleKeepAlive";

/** Whether this build can stay connected in the background. */
export const keepAliveSupported = !!native;

export const useKeepAlive = create<{ running: boolean }>()(() => ({ running: false }));

// The task lasts until stopKeepAlive(): while it runs, React Native keeps JS timers going.
let release: (() => void) | null = null;
if (native) {
  AppRegistry.registerHeadlessTask(TASK, () => () =>
    new Promise<void>((resolve) => {
      release?.();
      release = resolve;
    })
  );
}

let wanted = false;

function startNow() {
  if (!native || AppState.currentState !== "active") return;
  try {
    // Just "Flackle": no "connected" line in your notifications.
    const ok = native.start("Flackle", "");
    useKeepAlive.setState({ running: ok && native.isRunning() });
  } catch {
    useKeepAlive.setState({ running: false });
  }
}

function stopNow() {
  if (!native) return;
  try {
    native.stop();
  } catch {}
  const r = release;
  release = null;
  r?.();
  useKeepAlive.setState({ running: false });
}

let appStateSub: { remove(): void } | null = null;

/**
 * Turns the background connection on or off. On means: signed in to Flackle, notifications on,
 * and "Stay connected in the background" on.
 */
export function setKeepAlive(on: boolean) {
  if (!native) return;
  const s = useSettings.getState();
  on = on && s.notifications && s.stayConnected;
  wanted = on;
  try {
    native.setWanted(on);
  } catch {}
  if (!on) {
    appStateSub?.remove();
    appStateSub = null;
    return stopNow();
  }
  if (!appStateSub) {
    appStateSub = AppState.addEventListener("change", (st) => {
      if (st === "active" && wanted) startNow();
    });
  }
  startNow();
}
