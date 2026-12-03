// What the app has learned about Flackle's less-documented features by watching flackle.com
// (feature setup, and sign-in). Only shapes are kept: field names and kinds, never content.
// Each resolver below turns those observations into a concrete protocol, falling back to
// sensible defaults that follow Flackle's naming style (send_message / send_channel_message).

import AsyncStorage from "@react-native-async-storage/async-storage";
import { create } from "zustand";

import { templatePath } from "./endpoints";
import type { CaptureEvent, Shape } from "./session";

export interface LearnedCall {
  method: string;
  path: string; // templated: /api/servers/:id/...
  contentType?: string;
  body?: Shape;
  response?: Shape;
  status: number;
}

export interface LearnedFrame {
  dir: "in" | "out";
  type: string;
  shape: Shape;
}

/** GIF search/trending request seen on flackle.com; "{q}" marks where the search text goes. */
export interface LearnedGif {
  kind: "search" | "trending";
  url: string;
  /** On Flackle's own API (send the session) or a GIF provider directly. */
  flackle: boolean;
}

export interface Learned {
  gifs: LearnedGif[];
  calls: LearnedCall[];
  frames: LearnedFrame[];
  sockets: string[];
  rtcSeen: boolean;
  /** Page path (templated) where a voice connection reached "connected". */
  voicePage?: string;
}

const KEY = "flackle.learned.v1";
const empty = (): Learned => ({ gifs: [], calls: [], frames: [], sockets: [], rtcSeen: false });

interface LearnedStore extends Learned {
  loaded: boolean;
  load(): Promise<void>;
  apply(ev: CaptureEvent): void;
  reset(): Promise<void>;
}

let saveTimer: ReturnType<typeof setTimeout> | null = null;

export const useLearned = create<LearnedStore>()((set, get) => {
  const save = () => {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      const { gifs, calls, frames, sockets, rtcSeen, voicePage } = get();
      AsyncStorage.setItem(KEY, JSON.stringify({ gifs, calls, frames, sockets, rtcSeen, voicePage })).catch(() => {});
    }, 300);
  };
  return {
    ...empty(),
    loaded: false,
    async load() {
      if (get().loaded) return;
      try {
        const raw = await AsyncStorage.getItem(KEY);
        set({ ...empty(), ...(raw ? JSON.parse(raw) : {}), loaded: true });
      } catch {
        set({ loaded: true });
      }
    },
    apply(ev) {
      const s = get();
      switch (ev.kind) {
        case "http": {
          const m = ev.data.method.toUpperCase();
          if (ev.data.status >= 400) return;
          if (m === "GET") {
            if (!ev.data.gif) return;
            let u: URL;
            try {
              u = new URL(ev.data.url);
            } catch {
              return;
            }
            // Keep the request's form, never the search text itself.
            const qKey = ["q", "query", "search", "term", "s", "keyword"].find((k) => u.searchParams.has(k));
            for (const k of ["pos", "offset", "cursor", "page", "next"]) u.searchParams.delete(k);
            if (qKey) u.searchParams.set(qKey, "__Q__");
            const gif: LearnedGif = { kind: qKey ? "search" : "trending", url: u.toString().replace("__Q__", "{q}"), flackle: /flackle\.com$/.test(u.hostname) };
            set({ gifs: [...s.gifs.filter((g) => g.kind !== gif.kind), gif] });
            return save();
          }
          let path: string;
          try {
            const u = new URL(ev.data.url);
            if (!/flackle\.com$/.test(u.hostname)) return;
            path = templatePath(u.pathname).replace(/(\/reactions?\/)[^/]+/i, "$1:emoji");
          } catch {
            return;
          }
          const call: LearnedCall = { method: m, path, contentType: ev.data.contentType, body: ev.data.body, response: ev.data.response, status: ev.data.status };
          const calls = s.calls.filter((c) => !(c.method === m && c.path === path));
          set({ calls: [...calls, call].slice(-60) });
          return save();
        }
        case "frame": {
          const { dir, type, shape } = ev.data;
          const frames = s.frames.filter((f) => !(f.dir === dir && f.type === type));
          set({ frames: [...frames, { dir, type, shape }].slice(-200) });
          return save();
        }
        case "socket":
          if (s.sockets.includes(ev.data.host)) return;
          set({ sockets: [...s.sockets, ev.data.host].slice(-10) });
          return save();
        case "rtc":
          set({ rtcSeen: true, voicePage: ev.data.state === "connected" ? ev.data.path : s.voicePage });
          return save();
      }
    },
    async reset() {
      set({ ...empty() });
      await AsyncStorage.removeItem(KEY);
    },
  };
});

// ---------- helpers ----------

const keysOf = (shape: Shape): string[] => (shape && typeof shape === "object" && !Array.isArray(shape) ? Object.keys(shape) : []);
const outFrames = () => useLearned.getState().frames.filter((f) => f.dir === "out");
const isRemove = (t: string) => /remove|delete|unreact|clear|undo/i.test(t);

/** Fills ":id" placeholders in order, and ":emoji". */
export function fillPath(tpl: string, ids: string[], emoji?: string): string {
  let i = 0;
  return tpl.replace(/:id/g, () => encodeURIComponent(ids[i++] ?? "")).replace(":emoji", emoji ? encodeURIComponent(emoji) : "");
}

// ---------- reactions ----------

export type ReactionProtocol =
  | { mode: "frame"; learned: boolean; add: { dm: string; channel: string }; remove: { dm: string; channel: string }; emojiKey: string }
  | { mode: "rest"; learned: true; add: { method: string; path: string }; remove: { method: string; path: string } };

export function reactionProtocol(): ReactionProtocol {
  const frames = outFrames().filter((f) => /react/i.test(f.type));
  const calls = useLearned.getState().calls.filter((c) => /react/i.test(c.path));
  if (frames.length) {
    const pick = (remove: boolean, channel: boolean) =>
      frames.find((f) => isRemove(f.type) === remove && /channel/i.test(f.type) === channel)?.type ??
      frames.find((f) => isRemove(f.type) === remove)?.type;
    const emojiKey = ["emoji", "emoji_name", "reaction", "name", "emoji_id"].find((k) => frames.some((f) => keysOf(f.shape).includes(k))) ?? "emoji";
    const addDm = pick(false, false), addCh = pick(false, true), remDm = pick(true, false), remCh = pick(true, true);
    if (addDm || addCh) {
      return {
        mode: "frame",
        learned: true,
        add: { dm: addDm ?? addCh!, channel: addCh ?? addDm! },
        remove: { dm: remDm ?? remCh ?? (addDm ?? addCh!).replace(/add/i, "remove"), channel: remCh ?? remDm ?? (addCh ?? addDm!).replace(/add/i, "remove") },
        emojiKey,
      };
    }
  }
  if (calls.length) {
    const add = calls.find((c) => c.method !== "DELETE") ?? calls[0];
    const remove = calls.find((c) => c.method === "DELETE") ?? { method: "DELETE", path: add.path };
    return { mode: "rest", learned: true, add: { method: add.method, path: add.path }, remove: { method: remove.method, path: remove.path } };
  }
  // Default guess in Flackle's naming style.
  return {
    mode: "frame",
    learned: false,
    add: { dm: "add_reaction", channel: "add_channel_reaction" },
    remove: { dm: "remove_reaction", channel: "remove_channel_reaction" },
    emojiKey: "emoji",
  };
}

// ---------- uploads ----------

export interface UploadProtocol {
  learned: boolean;
  /** Candidate upload paths, tried in order (":id" filled with the scope's ids). */
  paths: string[];
  method: string;
  fileField: string;
  /** Key the send frame uses for attachments, and whether it wants ids or objects. */
  sendKey: string;
  sendAs: "objects" | "ids";
}

function fileFieldOf(body: Shape): string | undefined {
  const form = body?.__form;
  if (!form) return undefined;
  return Object.keys(form).find((k) => typeof form[k] === "string" && form[k].startsWith("<file"));
}

export function uploadProtocol(): UploadProtocol {
  const calls = useLearned.getState().calls;
  const up = calls.find((c) => fileFieldOf(c.body)) ?? calls.find((c) => /multipart/i.test(c.contentType ?? "") || /upload|attach|file|media/i.test(c.path));
  const send = outFrames().find((f) => /send/i.test(f.type) && keysOf(f.shape).some((k) => /attach|file|media|upload|image/i.test(k)));
  let sendKey = "attachments", sendAs: "objects" | "ids" = "objects";
  if (send) {
    sendKey = keysOf(send.shape).find((k) => /attach|file|media|upload|image/i.test(k))!;
    const v = send.shape[sendKey];
    sendAs = Array.isArray(v) && typeof v[0] === "string" ? "ids" : /_ids$/.test(sendKey) ? "ids" : "objects";
  }
  if (up) {
    return { learned: true, paths: [up.path], method: up.method, fileField: fileFieldOf(up.body) ?? "file", sendKey, sendAs };
  }
  return {
    learned: !!send,
    paths: ["/api/attachments", "/api/upload", "/api/uploads", "/api/files", "/api/media", "/api/servers/:id/channels/:id/attachments", "/api/conversations/:id/attachments"],
    method: "POST",
    fileField: "file",
    sendKey,
    sendAs,
  };
}

// ---------- voice ----------

/** Page path for a voice channel, if setup saw one connect (ids filled server, channel). */
export const voicePageTemplate = () => useLearned.getState().voicePage;

/** A short human summary of what has been learned, for Diagnostics and setup. */
export function learnedSummary() {
  const r = reactionProtocol();
  const u = uploadProtocol();
  return {
    reactions: r.learned ? (r.mode === "frame" ? `frames ${r.add.dm} / ${r.remove.dm}` : `${r.add.method} ${r.add.path}`) : "default guess",
    uploads: u.learned ? `${u.method} ${u.paths[0]} (field "${u.fileField}", send "${u.sendKey}")` : "default guess",
    voice: useLearned.getState().voicePage ? `page ${useLearned.getState().voicePage}` : useLearned.getState().rtcSeen ? "voice seen, page unknown" : "not seen yet",
    gifs: useLearned.getState().gifs.length
      ? useLearned.getState().gifs.map((g) => `${g.kind}: ${g.flackle ? "Flackle API" : new URL(g.url).host}`).join(", ")
      : "default guess",
    sockets: useLearned.getState().sockets,
  };
}
