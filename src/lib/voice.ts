// Voice call state. The call itself runs in Flackle's own voice engine (see VoiceHost and
// voiceBridge.ts); this store holds what the native UI shows and the commands it sends.

import { PermissionsAndroid, Platform } from "react-native";
import { create } from "zustand";

import { ORIGIN } from "./flackle/endpoints";
import { toUser } from "./flackle/normalize";
import type { Channel, Conversation, Frame, Server } from "./flackle/types";
import { tapFrames, useChat } from "./store";
import { voiceCall } from "./voiceBridge";
import { keepAliveNative } from "./keepAlive";
import { useSettings } from "./settings";
import { toast } from "./toast";

export type VoiceStatus = "idle" | "joining" | "connected" | "failed" | "leaving";

export interface VoiceParticipant {
  id: string;
  name: string;
  avatarUrl?: string;
  muted?: boolean;
  deafened?: boolean;
  speaking?: boolean;
  /** Camera on. */
  video?: boolean;
  /** Sharing their screen. */
  sharing?: boolean;
}

const REASONS: Record<string, string> = {
  "not-signed-in": "Flackle's voice page isn't signed in. Sign out and sign in again.",
  "channel-not-found": "Couldn't find this channel on Flackle's page. Open the page and tap it yourself.",
  "no-voice-started": "Flackle's page didn't start a call. Open the page and join from there.",
  "join-refused": "Flackle didn't let you join. You may not have permission to join this channel.",
  "engine-not-found": "Couldn't reach Flackle's call engine. Open the page and start the call from there.",
  "rtc-timeout": "The call didn't connect. Check your connection and try again.",
  "rtc-failed": "The call connection failed. Try again.",
  mic: "Flackle can't use the microphone. Turn it on in your phone's Settings.",
  screen: "Couldn't share your screen. You may not have permission to share video in this channel.",
};

export interface IncomingCall {
  conversationId: string;
  name: string;
  avatarUrl?: string;
  expiresAt: number;
}

interface VoiceStore {
  status: VoiceStatus;
  demo: boolean;
  /** "guild" = a server voice channel, "dm" = a call in a DM or group DM. */
  kind: "guild" | "dm";
  /** For DM calls: ring the others when starting. */
  ring: boolean;
  serverId?: string;
  serverName?: string;
  channelId?: string;
  channelName?: string;
  pageUrl: string;
  muted: boolean;
  deafened: boolean;
  selfLevel: number;
  remoteLevel: number;
  startedAt?: number;
  error?: string;
  showPage: boolean;
  /** Who is in each voice channel, from Flackle's voice frames. */
  channelStates: Record<string, Record<string, VoiceParticipant>>;
  /** Next script for the voice web view to run. */
  command: { seq: number; js: string } | null;
  /** Someone is calling you in a DM. */
  incoming: IncomingCall | null;
  /** Changes with every new call, so each call gets a fresh copy of Flackle's page. */
  session: number;

  join(server: Server | undefined, channel: Channel): void;
  /** Starts (ring = true) or joins a call in a DM or group DM. */
  callDm(conv: Pick<Conversation, "id" | "name">, ring?: boolean): void;
  answer(): void;
  decline(): void;
  leave(): void;
  toggleMute(): void;
  toggleDeafen(): void;
  /** Your camera, through Flackle's call. */
  camera: boolean;
  toggleCamera(): Promise<void>;
  /** Shows Flackle's own call page with cameras and screen shares; watches a screen share if given. */
  watchVideo(userId?: string): void;
  /** You're sharing your screen (Android). */
  sharing: boolean;
  toggleScreenShare(): void;
  /** Push to talk: true while the talk button is held. */
  talking: boolean;
  setTalking(on: boolean): void;
  /** Microphones the call page can use (loaded with loadMics). */
  mics: { id: string; label: string }[];
  loadMics(): void;
  /** Sends the voice settings (echo, noise, gain, push to talk, mic, speaker) to the call. */
  applyOptions(): void;
  /** Per-person volumes (percent, 100 = normal) and who you've muted just for yourself. */
  userVolumes: Record<string, number>;
  localMuted: string[];
  screenVolumes: Record<string, number>;
  setUserVolume(userId: string, volume: number): void;
  setLocalMute(userId: string, muted: boolean): void;
  setScreenVolume(userId: string, volume: number): void;
  setShowPage(v: boolean): void;
  retry(): void;
  onBridge(type: string, data: any): void;
  ingestFrame(f: Frame): void;
}

let demoTimers: ReturnType<typeof setTimeout | typeof setInterval>[] = [];
const clearDemo = () => {
  demoTimers.forEach((t) => clearTimeout(t as any));
  demoTimers.forEach((t) => clearInterval(t as any));
  demoTimers = [];
};

const voiceUser = (x: any): VoiceParticipant | null => {
  const raw = x?.user ?? x?.member?.user ?? x;
  if (!raw || (raw.id == null && raw.user_id == null && !raw.username)) return null;
  const u = toUser({ ...raw, id: raw.id ?? raw.user_id ?? x?.user_id });
  return {
    id: u.id,
    name: u.displayName,
    avatarUrl: u.avatarUrl,
    muted: !!(x?.self_mute ?? x?.muted ?? x?.mute),
    deafened: !!(x?.self_deaf ?? x?.deafened ?? x?.deaf),
    speaking: !!x?.speaking,
  };
};

export const useVoice = create<VoiceStore>()((set, get) => {
  let seq = 0;
  // Several commands in a row run together (the web view runs one script per update).
  let buffer = "";
  const run = (js: string) => {
    const first = !buffer;
    buffer += js;
    if (first)
      setTimeout(() => {
        const all = buffer;
        buffer = "";
        set({ command: { seq: ++seq, js: all } });
      }, 0);
  };

  const options = () => {
    const v = useSettings.getState();
    return { echo: v.voiceEchoCancellation, noise: v.voiceNoiseSuppression, agc: v.voiceAutoGain, ptt: v.voiceInputMode === "ptt", deviceId: v.voiceInputDevice || "" };
  };
  const applyRoute = () => {
    try {
      keepAliveNative?.setAudioRoute(useSettings.getState().voiceOutput);
    } catch {}
  };
  const stopSharing = () => {
    try {
      if (keepAliveNative?.isScreenSharing()) keepAliveNative.stopScreenShare();
    } catch {}
    if (get().sharing) set({ sharing: false });
  };

  const joinArgs = () => {
    const s = get();
    return {
      kind: s.kind, serverId: s.serverId, serverName: s.serverName, channelId: s.channelId, channelName: s.channelName,
      conversationId: s.kind === "dm" ? s.channelId : undefined, ring: s.ring, muted: s.muted, deafened: s.deafened,
    };
  };

  /** Android asks for the microphone before Flackle's page can use it. */
  const micAllowed = async () => {
    if (Platform.OS !== "android") return true;
    try {
      const r = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO);
      return r === PermissionsAndroid.RESULTS.GRANTED;
    } catch {
      return true;
    }
  };

  const start = (fields: Partial<VoiceStore>) => {
    const s = get();
    if (s.status !== "idle") get().leave();
    const demo = useChat.getState().backend?.kind === "demo";
    set({
      status: "joining", demo, muted: false, deafened: false, camera: false, error: undefined, startedAt: undefined, showPage: false, selfLevel: 0, remoteLevel: 0,
      ring: false, serverId: undefined, serverName: undefined, session: s.session + 1, ...fields,
    });
    if (!demo)
      void micAllowed().then((ok) => {
        if (!ok && get().status === "joining") set({ status: "failed", error: REASONS.mic });
      });
    return demo;
  };

  const demoJoin = (channelId: string) => {
    const me = useChat.getState().me;
    const people: VoiceParticipant[] = [
      { id: me?.id ?? "1000", name: me?.displayName ?? "You" },
      { id: "1001", name: "Marlowe", video: true },
      { id: "1005", name: "Pip", muted: true },
      { id: "1003", name: "Tovah" },
    ];
    demoTimers.push(
      setTimeout(() => {
        set((s) => ({
          status: "connected",
          startedAt: Date.now(),
          channelStates: { ...s.channelStates, [channelId]: Object.fromEntries(people.map((p) => [p.id, p])) },
        }));
      }, 1100)
    );
    demoTimers.push(
      setInterval(() => {
        const s = get();
        if (s.status !== "connected") return;
        const cur = { ...(s.channelStates[channelId] ?? {}) };
        for (const id of Object.keys(cur)) {
          const p = cur[id];
          const self = id === (me?.id ?? "1000");
          cur[id] = { ...p, speaking: self ? !s.muted && !s.deafened && Math.random() < 0.3 : !p.muted && !s.deafened && Math.random() < 0.35 };
        }
        set({ channelStates: { ...s.channelStates, [channelId]: cur } });
      }, 700)
    );
  };

  return {
    status: "idle",
    demo: false,
    kind: "guild",
    ring: false,
    pageUrl: ORIGIN + "/app",
    incoming: null,
    camera: false,
    sharing: false,
    talking: false,
    mics: [],
    userVolumes: {},
    localMuted: [],
    screenVolumes: {},
    session: 0,
    muted: false,
    deafened: false,
    selfLevel: 0,
    remoteLevel: 0,
    showPage: false,
    channelStates: {},
    command: null,

    join(server, channel) {
      const s = get();
      if (s.status !== "idle" && s.channelId === channel.id && s.status !== "failed") return;
      // Opening Flackle's web app on the server loads its channels (and your permissions there).
      const demo = start({
        kind: "guild", serverId: channel.serverId, serverName: server?.name, channelId: channel.id, channelName: channel.name,
        pageUrl: `${ORIGIN}/app/channels/${channel.serverId}`,
      });
      if (demo) demoJoin(channel.id);
      // Live: VoiceHost mounts the page and sends join once it has loaded.
    },

    callDm(conv, ring = true) {
      const s = get();
      if (s.status !== "idle" && s.channelId === conv.id && s.status !== "failed") return;
      const demo = start({ kind: "dm", ring, channelId: conv.id, channelName: conv.name, pageUrl: `${ORIGIN}/app/conversations/${conv.id}` });
      if (demo) demoJoin(conv.id);
    },

    answer() {
      const inc = get().incoming;
      if (!inc) return;
      set({ incoming: null });
      get().callDm({ id: inc.conversationId, name: inc.name }, false);
    },

    decline() {
      const inc = get().incoming;
      if (!inc) return;
      set({ incoming: null });
      declineCall(inc.conversationId);
    },

    leave() {
      const s = get();
      if (s.status === "idle") return;
      if (s.demo) {
        clearDemo();
        const me = useChat.getState().me;
        const ch = s.channelId;
        set((st) => {
          const states = { ...st.channelStates };
          if (ch && states[ch]) {
            const { [me?.id ?? "1000"]: _gone, ...rest } = states[ch];
            states[ch] = rest;
          }
          return { status: "idle", channelStates: states, startedAt: undefined };
        });
        return;
      }
      set({ status: "leaving" });
      stopSharing();
      run(voiceCall("leave"));
      try {
        keepAliveNative?.setAudioRoute("auto");
      } catch {}
      setTimeout(() => {
        if (get().status === "leaving") set({ status: "idle", startedAt: undefined, showPage: false });
      }, 1500);
    },

    toggleMute() {
      const muted = !get().muted;
      set({ muted });
      if (!get().demo) run(voiceCall("setMute", muted));
    },

    async toggleCamera() {
      const on = !get().camera;
      if (on && !get().demo && Platform.OS === "android") {
        const ok = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.CAMERA).catch(() => "denied");
        if (ok !== PermissionsAndroid.RESULTS.GRANTED) return void toast("Allow the camera for Flackle in your phone's settings.");
      }
      set({ camera: on });
      if (!get().demo) run(voiceCall("setCamera", on));
    },

    toggleScreenShare() {
      const s = get();
      if (s.demo) {
        set({ sharing: !s.sharing });
        return toast(s.sharing ? "Stopped sharing" : "Sharing your screen (demo)");
      }
      if (Platform.OS !== "android" || !keepAliveNative) return toast("Screen sharing from a phone works on Android.");
      if (s.sharing) {
        run(voiceCall("shareScreen", false));
        stopSharing();
      } else run(voiceCall("shareScreen", true));
    },

    setUserVolume(userId, volume) {
      set((st) => ({ userVolumes: { ...st.userVolumes, [userId]: volume } }));
      if (!get().demo) run(voiceCall("userVolume", { userId, volume }));
    },

    setLocalMute(userId, muted) {
      set((st) => ({ localMuted: muted ? [...st.localMuted.filter((x) => x !== userId), userId] : st.localMuted.filter((x) => x !== userId) }));
      if (!get().demo) run(voiceCall("localMute", { userId, muted }));
    },

    setScreenVolume(userId, volume) {
      set((st) => ({ screenVolumes: { ...st.screenVolumes, [userId]: volume } }));
      if (!get().demo) run(voiceCall("screenVolume", { userId, volume }));
    },

    setTalking(on) {
      if (get().talking === on) return;
      set({ talking: on });
      if (!get().demo) run(voiceCall("ptt", on));
    },

    loadMics() {
      if (get().demo) return set({ mics: [{ id: "default", label: "Phone microphone" }, { id: "bt", label: "Headset" }] });
      run(voiceCall("devices"));
    },

    applyOptions() {
      if (get().status === "idle" || get().demo) return;
      run(voiceCall("setOptions", options()));
      applyRoute();
    },

    watchVideo(userId) {
      set({ showPage: true });
      if (get().demo) return;
      run(voiceCall("setVisible", true));
      if (userId) run(voiceCall("watch", userId));
    },

    toggleDeafen() {
      const deafened = !get().deafened;
      set({ deafened });
      if (!get().demo) run(voiceCall("setDeafen", deafened));
    },

    setShowPage(v) {
      set({ showPage: v });
      if (!get().demo) run(voiceCall("setVisible", v));
    },

    retry() {
      const s = get();
      if (!s.channelId) return;
      set({ status: "joining", error: undefined });
      if (!s.demo) run(voiceCall("join", { ...joinArgs(), ring: false }));
    },

    onBridge(type, data) {
      const s = get();
      if (s.status === "idle") return;
      switch (type) {
        case "ready":
          // Fresh page (also after the system reloaded it): (re)join with what we know. Only the
          // first join of a new DM call rings.
          if (s.status === "joining" || s.status === "connected") {
            // Voice settings first, so the microphone starts the way you set it up.
            run(voiceCall("setOptions", options()));
            run(voiceCall("join", { ...joinArgs(), ring: s.ring && s.status === "joining" && !s.startedAt }));
            if (s.ring) set({ ring: false });
          }
          return;
        case "screen-request":
          // Flackle's page asked for the screen: Android asks you, then capture starts.
          if (!keepAliveNative) {
            run(voiceCall("screenFailed"));
            return;
          }
          // Already capturing (the call page was reloaded): carry on without asking again.
          try {
            const info = keepAliveNative.isScreenSharing() ? keepAliveNative.screenInfo() : null;
            if (info) {
              set({ sharing: true });
              run(voiceCall("screenReady", info));
              return;
            }
          } catch {}
          keepAliveNative
            .startScreenShare()
            .then((info) => {
              set({ sharing: true });
              run(voiceCall("screenReady", info));
            })
            .catch(() => {
              run(voiceCall("screenFailed"));
              set({ sharing: false });
            });
          return;
        case "screen-stopped":
          if (s.sharing) toast("Screen sharing stopped");
          stopSharing();
          return;
        case "userprefs":
          set({
            userVolumes: Object.fromEntries(Object.entries(data?.volumes ?? {}).map(([k, v]) => [String(k), Number(v)])),
            localMuted: Array.isArray(data?.muted) ? data.muted.map(String) : [],
            screenVolumes: Object.fromEntries(Object.entries(data?.screenVolumes ?? {}).map(([k, v]) => [String(k), Number(v)])),
          });
          return;
        case "devices":
          set({ mics: Array.isArray(data?.inputs) ? data.inputs.map((d: any) => ({ id: String(d.id), label: String(d.label || "Microphone") })) : [] });
          return;
        case "state":
          if (data.state === "connected") {
            run(voiceCall("setOptions", options()));
            run(voiceCall("userPrefs"));
            applyRoute();
            try {
              keepAliveNative?.boostWebViews();
              // Android closed and reopened the call page while you were sharing: share again.
              if (s.sharing && keepAliveNative?.isScreenSharing()) run(voiceCall("shareScreen", true));
            } catch {}
            if (s.showPage) run(voiceCall("setVisible", false));
            set({ status: "connected", error: undefined, startedAt: s.startedAt ?? Date.now(), showPage: false });
          }
          else if (data.state === "left") set({ status: "idle", startedAt: undefined, showPage: false });
          else if (data.state === "disconnected" && s.status === "connected") set({ status: "failed", error: "The call dropped. Try again." });
          return;
        case "local":
          set({ muted: !!data.muted, deafened: !!data.deafened });
          return;
        case "participants": {
          if (!data?.key || !Array.isArray(data.list)) return;
          const map: Record<string, VoiceParticipant> = {};
          for (const p of data.list)
            if (p?.id) map[String(p.id)] = { id: String(p.id), name: String(p.name ?? "Someone"), avatarUrl: p.avatarUrl, muted: !!p.muted, deafened: !!p.deafened, speaking: !!p.speaking, video: !!p.video, sharing: !!p.sharing };
          set((st) => ({ channelStates: { ...st.channelStates, [String(data.key)]: map } }));
          return;
        }
        case "error":
          if (data.reason === "screen") {
            stopSharing();
            return void toast(REASONS.screen);
          }
          if (data.reason === "camera") return void toast("Couldn't turn on your camera.");
          if (s.status === "connected" && data.reason !== "rtc-failed") return;
          set({ status: "failed", error: REASONS[data.reason] ?? "Couldn't join the call." });
          return;
        case "levels":
          set({ selfLevel: Number(data.self) || 0, remoteLevel: Number(data.remote) || 0 });
          return;
        case "frame":
          get().ingestFrame(data as Frame);
          return;
      }
    },

    ingestFrame(f) {
      const p = f.payload ?? {};
      const type = f.type;
      const chId = p.channel_id ?? p.voice_channel_id ?? p.channelId;
      const list = p.voice_states ?? p.participants ?? p.members ?? p.users;
      if (Array.isArray(list) && chId != null) {
        const map: Record<string, VoiceParticipant> = {};
        for (const x of list) {
          const v = voiceUser(x);
          if (v) map[v.id] = v;
        }
        set((s) => ({ channelStates: { ...s.channelStates, [String(chId)]: map } }));
        return;
      }
      const v = voiceUser(p);
      if (!v) return;
      if (/speaking/i.test(type)) {
        const speaking = !!(p.speaking ?? !/stop/i.test(type));
        set((s) => {
          const states = { ...s.channelStates };
          for (const [cid, m] of Object.entries(states)) if (m[v.id]) states[cid] = { ...m, [v.id]: { ...m[v.id], speaking } };
          return { channelStates: states };
        });
        return;
      }
      const left = /leave|left|disconnect|remove/i.test(type) || p.channel_id === null;
      set((s) => {
        const states: typeof s.channelStates = {};
        for (const [cid, m] of Object.entries(s.channelStates)) {
          const { [v.id]: _old, ...rest } = m;
          states[cid] = rest;
        }
        if (!left && chId != null) states[String(chId)] = { ...(states[String(chId)] ?? {}), [v.id]: v };
        return { channelStates: states };
      });
    },
  };
});

/** Tells Flackle you declined a call (it stops ringing on your other devices too). */
export function declineCall(conversationId: string) {
  const b: any = useChat.getState().backend;
  if (b?.kind === "live") b.rest.call(`/api/conversations/${conversationId}/voice/decline`, { method: "POST" }).catch(() => {});
}

// Voice state frames also arrive on the app's own Flackle socket, and so do incoming DM calls.
tapFrames.add((f) => {
  const p: any = f.payload ?? {};
  if (f.type === "call_ring") {
    const me = useChat.getState().me;
    const from = p.initiator ?? {};
    const cid = p.conversation_id != null ? String(p.conversation_id) : null;
    const v = useVoice.getState();
    if (!cid || (me && String(from.id) === me.id) || (v.status !== "idle" && v.channelId === cid)) return;
    const conv = useChat.getState().conversations.find((c) => c.id === cid);
    const name = conv && conv.members.length > 2 ? conv.name : String(from.display_name ?? from.username ?? conv?.name ?? "Someone");
    const ms = Number(p.expires_in_ms) || 45_000;
    useVoice.setState({ incoming: { conversationId: cid, name, avatarUrl: from.avatar_url ?? conv?.avatarUrl, expiresAt: Date.now() + ms } });
    setTimeout(() => {
      const cur = useVoice.getState().incoming;
      if (cur && cur.conversationId === cid && Date.now() >= cur.expiresAt - 50) useVoice.setState({ incoming: null });
    }, ms);
    return;
  }
  if (f.type === "call_ring_cancel") {
    const cid = p.conversation_id != null ? String(p.conversation_id) : null;
    if (useVoice.getState().incoming?.conversationId === cid) useVoice.setState({ incoming: null });
    return;
  }
  if (/voice|participant|speaking/i.test(f.type)) useVoice.getState().ingestFrame(f);
});

/** People in the call you're in, with you first and speaking from measured audio. */
export function callParticipants(s: VoiceStore, meId?: string, meName?: string): VoiceParticipant[] {
  if (!s.channelId) return [];
  const map = { ...(s.channelStates[s.channelId] ?? {}) };
  if (s.status === "connected") {
    const id = meId ?? (s.demo ? "1000" : "me");
    const cur = map[id] ?? { id, name: meName ?? "You" };
    // Your own mute/deafen state is known locally; speaking is measured from the mic when live.
    // Your camera and screen share show on your own tile too (tap it to see them).
    map[id] = { ...cur, muted: s.muted, deafened: s.deafened, speaking: s.demo ? !!cur.speaking && !s.muted && !s.deafened : s.selfLevel > 0.04, video: s.camera || !!cur.video, sharing: s.sharing || !!cur.sharing };
  }
  const list = Object.values(map);
  return list.sort((a, b) => (a.id === meId ? -1 : b.id === meId ? 1 : a.name.localeCompare(b.name)));
}

// Sharing stopped from Android's notification (or the system): the page notices by itself.
try {
  keepAliveNative?.addListener("onScreenShare", (e) => {
    if (e?.state === "stopped") useVoice.setState({ sharing: false });
  });
} catch {}
