// Starting Flackle without the app on screen (Android).
//
// When Android closes the app while "Stay connected in the background" is on, or after the phone
// restarts, the background-connection service comes back by itself and starts this task
// (modules/keep-alive: KeepAliveService → FlackleBootService). It signs in with the saved
// session and opens the live connection, so messages and calls notify again without opening the
// app. The task ends after a little while; the keep-alive task keeps timers running after that.
//
// This file is loaded before the app's screens (index.js), because a task has to be registered
// as soon as the JavaScript starts.

import { AppRegistry, Platform } from "react-native";

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

if (Platform.OS === "android") {
  AppRegistry.registerHeadlessTask("FlackleBoot", () => async () => {
    try {
      // Loaded here rather than at the top, so the app starts exactly as before when opened.
      const { useSettings } = require("./settings") as typeof import("./settings");
      if (!useSettings.persist.hasHydrated()) {
        await new Promise<void>((resolve) => {
          const off = useSettings.persist.onFinishHydration(() => {
            off();
            resolve();
          });
          setTimeout(resolve, 5000);
        });
      }
      require("./backgroundCheck");
      require("./ringing");
      require("./members");
      require("./customEmoji");
      const { useAuth } = require("./auth") as typeof import("./auth");
      await useAuth.getState().hydrate();
      const { keepAliveNative } = require("./keepAlive") as typeof import("./keepAlive");
      keepAliveNative?.startTask();
      // Long enough to connect and catch up; the keep-alive task holds things after this.
      await wait(30_000);
    } catch {}
  });
}
