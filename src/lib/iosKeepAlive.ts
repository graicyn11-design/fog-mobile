// "Stay connected in the background" on iPhone.
//
// iOS suspends apps a few seconds after they leave the screen, which closes Flackle's live
// connection, so messages and calls wouldn't notify until you open the app (Flackle doesn't send
// push notifications to this app). While this is on, the app plays a silent, looping sound in an
// audio session that mixes with other apps; iOS keeps apps that are playing audio running, so the
// connection stays up and notifications arrive right away. It uses some battery, and iOS shows
// nothing for it. It's off by default.

import { AppState, Platform } from "react-native";

import { useSettings } from "./settings";

let player: { loop: boolean; volume: number; play(): void; pause(): void; remove(): void } | null = null;
let sub: { remove(): void } | null = null;

export const iosKeepAliveSupported = Platform.OS === "ios";

async function start() {
  if (player) return;
  const audio = require("expo-audio") as typeof import("expo-audio");
  await audio.setAudioModeAsync({ playsInSilentMode: true, shouldPlayInBackground: true, interruptionMode: "mixWithOthers" });
  const p = audio.createAudioPlayer(require("../../assets/silence.wav"));
  p.loop = true;
  p.volume = 0;
  p.play();
  player = p as any;
}

function stop() {
  try {
    player?.pause();
    player?.remove();
  } catch {}
  player = null;
}

/** On when signed in, notifications are on and the iPhone setting is on. */
export function setIosKeepAlive(on: boolean) {
  if (!iosKeepAliveSupported) return;
  const s = useSettings.getState();
  on = on && s.notifications && s.iosStayConnected;
  if (!on) {
    sub?.remove();
    sub = null;
    return stop();
  }
  start().catch(() => {});
  // Another app's audio (or a call) can stop ours: start it again when coming back.
  if (!sub) sub = AppState.addEventListener("change", (st) => {
    if (st === "active" && !(player as any)?.playing) {
      stop();
      start().catch(() => {});
    }
  });
}
