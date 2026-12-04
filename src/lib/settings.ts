// App settings, saved on the device.

import AsyncStorage from "@react-native-async-storage/async-storage";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import type { ThemeId } from "./theme/themes";

export interface Settings {
  theme: ThemeId;
  followSystem: boolean; // use the light theme when the phone is in light mode
  lightTheme: ThemeId;
  textSize: number; // message text, in points before screen scaling
  compact: boolean;
  clock24: boolean;
  showAvatars: boolean;
  confirmDelete: boolean;
  enterSends: boolean;
  haptics: boolean;
  notifications: boolean;
  notifyServers: "all" | "mentions" | "none";
  notifyPreview: boolean; // show message text in notifications
  inAppBanners: boolean;
  /** Android: keep the connection open in the background for instant notifications. */
  stayConnected: boolean;
  /** iPhone: keep the app running in the background (with a silent audio session). */
  iosStayConnected: boolean;
  /** Messages from people you've blocked (Flackle's "Blocked message visibility"). */
  blockedMessages: "hide" | "collapsed" | "normal";
  /** Warn when a group DM has someone you've blocked in it. */
  groupDmBlockedWarnings: boolean;
  /** Voice: talk whenever you speak, or only while holding the talk button. */
  voiceInputMode: "voice" | "ptt";
  voiceNoiseSuppression: boolean;
  voiceEchoCancellation: boolean;
  voiceAutoGain: boolean;
  /** Microphone to use in calls (a device id from the call page), or "" for the default. */
  voiceInputDevice: string;
  /** Where call sound plays: chosen automatically, the loudspeaker, the earpiece or Bluetooth. */
  voiceOutput: "auto" | "speaker" | "earpiece" | "bluetooth";
}

export const defaultSettings: Settings = {
  theme: "dark",
  followSystem: true,
  lightTheme: "light",
  textSize: 15,
  compact: false,
  clock24: false,
  showAvatars: true,
  confirmDelete: true,
  enterSends: false,
  haptics: true,
  notifications: true,
  notifyServers: "mentions",
  notifyPreview: true,
  inAppBanners: true,
  stayConnected: true,
  iosStayConnected: false,
  blockedMessages: "collapsed",
  groupDmBlockedWarnings: true,
  voiceInputMode: "voice",
  voiceNoiseSuppression: true,
  voiceEchoCancellation: true,
  voiceAutoGain: true,
  voiceInputDevice: "",
  voiceOutput: "auto",
};

interface SettingsStore extends Settings {
  set<K extends keyof Settings>(key: K, value: Settings[K]): void;
  reset(): void;
}

export const useSettings = create<SettingsStore>()(
  persist(
    (set) => ({
      ...defaultSettings,
      set: (key, value) => set({ [key]: value } as Partial<Settings>),
      reset: () => set(defaultSettings),
    }),
    { name: "flackle.settings.v1", storage: createJSONStorage(() => AsyncStorage), version: 1 }
  )
);
