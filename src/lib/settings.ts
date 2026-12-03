// App settings, saved on the device. Several are native versions of Fog Client plugins.

import AsyncStorage from "@react-native-async-storage/async-storage";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import type { ThemeId } from "./theme/themes";

export interface Settings {
  theme: ThemeId;
  followSystem: boolean; // use a light theme when the phone is in light mode
  lightTheme: ThemeId;
  textSize: number; // message text, in points before screen scaling
  compact: boolean; // Fog "Compact Mode"
  clock24: boolean; // Fog "24-hour Timestamps"
  showAvatars: boolean;
  silentTyping: boolean; // Fog "Silent Typing"
  hideTyping: boolean; // Fog "Hide Typing Indicator"
  keepDeleted: boolean; // Fog "Message Logger"
  showEditHistory: boolean; // Fog "Message Logger" edit history
  clearUrls: boolean; // Fog "Clear URLs"
  confirmDelete: boolean; // Fog "Confirm Destructive Clicks"
  enterSends: boolean;
  haptics: boolean;
  blurImages: boolean; // Fog "Blur Images"
  notifications: boolean;
  notifyServers: "all" | "mentions" | "none";
  notifyPreview: boolean; // show message text in notifications
  inAppBanners: boolean;
}

export const defaultSettings: Settings = {
  theme: "fog",
  followSystem: false,
  lightTheme: "arctic",
  textSize: 15,
  compact: false,
  clock24: false,
  showAvatars: true,
  silentTyping: false,
  hideTyping: false,
  keepDeleted: true,
  showEditHistory: true,
  clearUrls: true,
  confirmDelete: true,
  enterSends: false,
  haptics: true,
  blurImages: false,
  notifications: true,
  notifyServers: "mentions",
  notifyPreview: true,
  inAppBanners: true,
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
    { name: "fog.settings.v1", storage: createJSONStorage(() => AsyncStorage), version: 1 }
  )
);
