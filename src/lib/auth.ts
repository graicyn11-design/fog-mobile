// Which backend is in use: your Flackle account, demo mode, or nothing (show the welcome screen).

import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";
import { create } from "zustand";

import { setBackgroundCheck } from "./backgroundCheck";
import { DemoBackend } from "./demo/demoBackend";
import { useLearned } from "./flackle/learned";
import { LiveBackend } from "./flackle/live";
import { Rest } from "./flackle/rest";
import { clearPendingSignIn, clearSession, loadPendingSignIn, loadSession, saveSession, type Session } from "./flackle/session";
import { setKeepAlive } from "./keepAlive";
import { setIosKeepAlive } from "./iosKeepAlive";
import { ensurePermission, initNotifications, registerPush } from "./notify";
import { useSettings } from "./settings";
import { useChat } from "./store";
import { useVoice } from "./voice";

type Mode = "live" | "demo" | null;
const MODE_KEY = "flackle.mode.v1";

interface Auth {
  ready: boolean;
  /** A sign-in was interrupted (e.g. the phone closed the app during 2FA): reopen it. */
  resumeSignIn: boolean;
  mode: Mode;
  session: Session | null;
  hydrate(): Promise<void>;
  signIn(session: Session): Promise<void>;
  startDemo(): Promise<void>;
  signOut(): Promise<void>;
  /** Re-run notification setup (after the setting is switched on). */
  setupNotifications(): Promise<void>;
}

export const useAuth = create<Auth>()((set, get) => {
  const startLive = (session: Session) => {
    const backend = new LiveBackend(session);
    useChat.getState().start(backend);
    get().setupNotifications();
  };

  return {
    ready: false,
    resumeSignIn: false,
    mode: null,
    session: null,

    async hydrate() {
      if (get().ready) return;
      initNotifications();
      await useLearned.getState().load();
      const mode = (await AsyncStorage.getItem(MODE_KEY).catch(() => null)) as Mode;
      if (mode === "live") {
        const session = await loadSession();
        if (session) {
          set({ mode, session, ready: true });
          startLive(session);
          return;
        }
      }
      if (mode === "demo") {
        set({ mode, ready: true });
        useChat.getState().start(new DemoBackend());
        return;
      }
      const pending = await loadPendingSignIn();
      set({ ready: true, mode: null, resumeSignIn: !!pending });
    },

    async signIn(session) {
      await saveSession(session);
      await Rest.forgetResolved(); // new account: discover endpoints again
      await AsyncStorage.setItem(MODE_KEY, "live");
      set({ mode: "live", session });
      startLive(session);
    },

    async startDemo() {
      await clearPendingSignIn();
      set({ resumeSignIn: false });
      await AsyncStorage.setItem(MODE_KEY, "demo");
      set({ mode: "demo", session: null });
      useChat.getState().start(new DemoBackend());
    },

    async signOut() {
      useVoice.getState().leave();
      useChat.getState().stop();
      setKeepAlive(false);
      setIosKeepAlive(false);
      await setBackgroundCheck(false);
      if (Platform.OS !== "web") Notifications.setBadgeCountAsync(0).catch(() => {});
      await clearSession().catch(() => {});
      await AsyncStorage.removeItem(MODE_KEY);
      set({ mode: null, session: null });
    },

    async setupNotifications() {
      if (get().mode !== "live") {
        setIosKeepAlive(false);
        return setKeepAlive(false);
      }
      if (!useSettings.getState().notifications) {
        setKeepAlive(false);
        setIosKeepAlive(false);
        return setBackgroundCheck(false);
      }
      const ok = await ensurePermission().catch(() => false);
      if (!ok) {
        setIosKeepAlive(false);
        return setKeepAlive(false);
      }
      setKeepAlive(true);
      setIosKeepAlive(true);
      await setBackgroundCheck(true);
      const b = useChat.getState().backend;
      if (b?.kind === "live") registerPush((b as LiveBackend).rest).catch(() => {});
    },
  };
});
