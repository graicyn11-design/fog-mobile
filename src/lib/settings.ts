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
