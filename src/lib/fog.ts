// Fog Client for the mobile app: the plugins and themes from Fog Client (the desktop client),
// rebuilt natively and kept under Settings → Fog Client, the way Vencord lives in Discord's
// settings. Only plugins that make sense on a phone are here; desktop-only ones (hover effects,
// keyboard shortcuts, sidebar sizes) are left out.

import AsyncStorage from "@react-native-async-storage/async-storage";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

export type OptionDef =
  | { type: "switch"; label: string; default: boolean }
  | { type: "choice"; label: string; default: string; choices: [value: string, label: string][] }
  | { type: "number"; label: string; default: number; min: number; max: number; step: number; unit?: string }
  | { type: "text"; label: string; default: string; placeholder?: string; multiline?: boolean; hint?: string }
  | { type: "color"; label: string; default: string; swatches: string[] };

export type PluginCategory = "Chat" | "Sending" | "Privacy" | "Look";

export interface PluginDef {
  id: string;
  name: string;
  description: string;
  category: PluginCategory;
  options?: Record<string, OptionDef>;
}

const SWATCHES = ["#f83c3c", "#ff7a45", "#f5b84a", "#3ecf8e", "#2dd4bf", "#38bdf8", "#6c8cff", "#a78bfa", "#f472b6", "#e5e7eb"];

export const PLUGINS: PluginDef[] = [
  // ---- Chat ----
  {
    id: "messageLogger", name: "Message Logger", category: "Chat",
    description: "Keep deleted messages on screen, marked in red, and see the earlier versions of edited ones.",
    options: {
      deleted: { type: "switch", label: "Keep deleted messages", default: true },
      edits: { type: "switch", label: "Keep edit history", default: true },
    },
  },
  { id: "hideTyping", name: "Hide Typing Indicator", category: "Chat", description: "Hide the “… is typing” row from other people. Pairs well with Silent Typing." },
  { id: "messageClickActions", name: "Double-Tap Actions", category: "Chat", description: "Double-tap a message to reply to it, or to edit it if it's yours." },
  { id: "scrollButtons", name: "Jump to Present", category: "Chat", description: "A button to jump back to the newest message when you've scrolled up." },
  {
    id: "keywordHighlight", name: "Keyword Highlight", category: "Chat",
    description: "Highlight messages that contain words you choose.",
    options: {
      words: { type: "text", label: "Words", default: "", placeholder: "pizza, deploy, @everyone", hint: "Separate words with commas." },
      color: { type: "choice", label: "Color", default: "yellow", choices: [["yellow", "Yellow"], ["red", "Red"], ["green", "Green"], ["blue", "Blue"], ["purple", "Purple"]] },
    },
  },
  {
    id: "jumboEmoji", name: "Jumbo Emoji", category: "Chat", description: "Make emoji in messages larger and easier to read.",
    options: { size: { type: "number", label: "Size", default: 1.6, min: 1.2, max: 3, step: 0.2, unit: "×" } },
  },
  { id: "mentionPill", name: "Mention Pills", category: "Chat", description: "Show @mentions inside messages as colored pills." },
  { id: "fullTimestamps", name: "Full Timestamps", category: "Chat", description: "Show seconds on message times." },
  {
    id: "timestampStyle", name: "Timestamp Style", category: "Chat", description: "Show the time next to every message, not just the first of a group, and pick its color.",
    options: { color: { type: "color", label: "Color", default: "", swatches: ["", ...SWATCHES] } },
  },
  // ---- Sending ----
  { id: "silentTyping", name: "Silent Typing", category: "Sending", description: "Don't tell others when you're typing." },
  {
    id: "caps", name: "Case Changer", category: "Sending", description: "Change the case of messages you send.",
    options: { mode: { type: "choice", label: "Style", default: "upper", choices: [["upper", "UPPER"], ["lower", "lower"], ["mock", "mOcK"], ["title", "Title"]] } },
  },
  { id: "capsGuard", name: "Caps-Lock Guard", category: "Sending", description: "Ask before sending a long message that's entirely UPPERCASE." },
  { id: "clearUrls", name: "Clear URLs", category: "Sending", description: "Remove tracking bits (utm_, fbclid, si=…) from links you send or edit." },
  {
    id: "textReplace", name: "Text Replace", category: "Sending", description: "Find-and-replace rules for messages you send or edit.",
    options: {
      rules: {
        type: "text", label: "Rules", default: "", multiline: true, placeholder: "brb => be right back\n/\\bu\\b/gi => you",
        hint: "One rule per line: find => replace. Use /pattern/flags for a regular expression.",
      },
    },
  },
  // ---- Privacy ----
  {
    id: "privacy", name: "Streamer Mode", category: "Privacy", description: "Hide names and profile pictures in chats, for screen sharing and screenshots.",
    options: {
      names: { type: "switch", label: "Hide names", default: true },
      avatars: { type: "switch", label: "Hide profile pictures", default: true },
    },
  },
  { id: "blurImages", name: "Click to Reveal Images", category: "Privacy", description: "Blur photos and GIFs in messages until you tap them." },
  { id: "hideAttachments", name: "Text-Only Mode", category: "Privacy", description: "Hide photos and GIFs in messages; a small chip still opens them." },
  { id: "pauseGifs", name: "Pause GIFs", category: "Privacy", description: "Keep GIFs still until you open them. Saves battery and calms busy chats." },
  // ---- Look ----
  {
    id: "accentColor", name: "Accent Color", category: "Look", description: "Change the accent used for links, buttons and highlights.",
    options: { color: { type: "color", label: "Color", default: "#6c8cff", swatches: SWATCHES } },
  },
  {
    id: "squareAvatars", name: "Square Avatars", category: "Look", description: "Rounded-square profile pictures instead of circles.",
    options: { radius: { type: "number", label: "Corner radius", default: 28, min: 0, max: 45, step: 5, unit: "%" } },
  },
  { id: "monoAvatars", name: "Monochrome Letter Avatars", category: "Look", description: "Give the letter avatars (people without a picture) one neutral color." },
  {
    id: "roundedMedia", name: "Rounded Images", category: "Look", description: "Set how round the corners of photos and GIFs are.",
    options: { radius: { type: "number", label: "Corner radius", default: 18, min: 0, max: 32, step: 2, unit: "pt" } },
  },
  {
    id: "dim", name: "Extra Dim", category: "Look", description: "Dim the whole app below the darkest theme, easy on late-night eyes.",
    options: { brightness: { type: "number", label: "Brightness", default: 75, min: 30, max: 95, step: 5, unit: "%" } },
  },
  {
    id: "background", name: "Chat Background", category: "Look", description: "Put a picture behind your chats.",
    options: {
      url: { type: "text", label: "Picture link", default: "", placeholder: "https://…/wallpaper.jpg" },
      dim: { type: "number", label: "Darken", default: 70, min: 0, max: 95, step: 5, unit: "%" },
    },
  },
  {
    id: "readingWidth", name: "Reading Width", category: "Look", description: "Limit how wide messages get on tablets and landscape screens.",
    options: { width: { type: "number", label: "Max width", default: 720, min: 400, max: 1200, step: 40, unit: "pt" } },
  },
  { id: "reduceMotion", name: "Reduce Motion", category: "Look", description: "Turn off fades and sliding animations." },
];

export const pluginById = (id: string) => PLUGINS.find((p) => p.id === id);

interface FogState {
  enabled: Record<string, boolean>;
  options: Record<string, Record<string, unknown>>;
  /** A Fog Client theme id (see theme/fogThemes.ts), or null for the app's own themes. */
  theme: string | null;
  toggle(id: string, on?: boolean): void;
  setOption(id: string, key: string, value: unknown): void;
  setTheme(id: string | null): void;
  resetAll(): void;
}

export const useFog = create<FogState>()(
  persist(
    (set) => ({
      enabled: {},
      options: {},
      theme: null,
      toggle: (id, on) => set((s) => ({ enabled: { ...s.enabled, [id]: on ?? !s.enabled[id] } })),
      setOption: (id, key, value) => set((s) => ({ options: { ...s.options, [id]: { ...(s.options[id] ?? {}), [key]: value } } })),
      setTheme: (theme) => set({ theme }),
      resetAll: () => set({ enabled: {}, options: {}, theme: null }),
    }),
    { name: "flackle.fog.v1", storage: createJSONStorage(() => AsyncStorage), version: 1 }
  )
);

const defaultOf = (id: string, key: string) => (pluginById(id)?.options?.[key] as { default?: unknown } | undefined)?.default;

/** Inside components: is a plugin on? */
export const usePlugin = (id: string) => useFog((s) => !!s.enabled[id]);
/** Inside components: a plugin option (its default when unset). */
export function useOpt<T>(id: string, key: string): T {
  return useFog((s) => (s.options[id]?.[key] ?? defaultOf(id, key)) as T);
}
/** Outside components. */
export const pluginOn = (id: string) => !!useFog.getState().enabled[id];
export function opt<T>(id: string, key: string): T {
  return (useFog.getState().options[id]?.[key] ?? defaultOf(id, key)) as T;
}

// ---------- Sending plugins: applied to what you send or edit ----------

const TRACKING = [/^utm_/i, /^fbclid$/i, /^gclid$/i, /^dclid$/i, /^gbraid$/i, /^wbraid$/i, /^msclkid$/i, /^yclid$/i, /^twclid$/i, /^ttclid$/i, /^mc_(cid|eid)$/i, /^_hs(enc|mi)$/i, /^igshid$/i, /^si$/i, /^ref_src$/i, /^ref_url$/i, /^spm$/i, /^mkt_tok$/i];

function clearUrls(text: string) {
  return text.replace(/https?:\/\/[^\s<>]+/g, (raw) => {
    try {
      const u = new URL(raw);
      const keys = [...u.searchParams.keys()];
      let changed = false;
      for (const k of keys) if (TRACKING.some((re) => re.test(k))) {
        u.searchParams.delete(k);
        changed = true;
      }
      if (!changed) return raw;
      let out = u.toString();
      if (!u.search && out.endsWith("?")) out = out.slice(0, -1);
      return out;
    } catch {
      return raw;
    }
  });
}

function parseRules(text: string) {
  const rules: { find: RegExp | string; replace: string }[] = [];
  for (const line of (text || "").split("\n")) {
    const i = line.indexOf("=>");
    if (i < 0) continue;
    const find = line.slice(0, i).trim();
    const replace = line.slice(i + 2).trim();
    if (!find) continue;
    const re = find.match(/^\/(.+)\/([a-z]*)$/);
    if (re) {
      try {
        rules.push({ find: new RegExp(re[1], re[2].includes("g") ? re[2] : re[2] + "g"), replace });
      } catch {}
    } else rules.push({ find, replace });
  }
  return rules;
}

const caseOf: Record<string, (t: string) => string> = {
  upper: (t) => t.toUpperCase(),
  lower: (t) => t.toLowerCase(),
  mock: (t) => { let i = 0; return t.replace(/[a-z]/gi, (c) => (i++ % 2 ? c.toUpperCase() : c.toLowerCase())); },
  title: (t) => t.replace(/\b([a-z])([a-z']*)/gi, (_, a: string, b: string) => a.toUpperCase() + b.toLowerCase()),
};

/** Applies the sending plugins to a message's text. Links and mentions are left alone by Case Changer. */
export function transformOutgoing(text: string): string {
  let out = text;
  if (pluginOn("textReplace")) {
    for (const r of parseRules(opt<string>("textReplace", "rules"))) out = typeof r.find === "string" ? out.split(r.find).join(r.replace) : out.replace(r.find, r.replace);
  }
  if (pluginOn("caps")) {
    const fn = caseOf[opt<string>("caps", "mode")] ?? caseOf.upper;
    out = out.split(/(https?:\/\/\S+|@[\w.\-]+|:[\w+-]+:)/).map((part, i) => (i % 2 ? part : fn(part))).join("");
  }
  if (pluginOn("clearUrls")) out = clearUrls(out);
  return out;
}

/** Caps-Lock Guard: a long message that's all capitals. */
export function looksLikeShouting(text: string) {
  if (!pluginOn("capsGuard")) return false;
  const letters = text.replace(/https?:\/\/\S+/g, "").replace(/[^a-z]/gi, "");
  return letters.length >= 12 && letters === letters.toUpperCase();
}

export const KEYWORD_COLORS: Record<string, string> = {
  yellow: "rgba(250,204,21,0.22)", red: "rgba(239,68,68,0.24)", green: "rgba(52,211,153,0.22)", blue: "rgba(96,165,250,0.24)", purple: "rgba(167,139,250,0.24)",
};
