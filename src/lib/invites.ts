// Flackle server invites: flackle.com/invite/CODE links (CONFIRMED format from flackle.com/app,
// codes are 3–25 letters, digits, - or _, compared in upper case).

import { create } from "zustand";

import type { InviteInfo } from "./flackle/types";
import { useChat } from "./store";

const RE = /(?:https?:\/\/)?(?:www\.)?flackle\.com\/invite\/([A-Za-z0-9_-]{3,25})(?![A-Za-z0-9_-])/gi;

/** Invite codes in a message's text (each once, at most three). */
export function inviteCodesIn(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(RE)) {
    const c = m[1].toUpperCase();
    if (!out.includes(c)) out.push(c);
    if (out.length >= 3) break;
  }
  return out;
}

export function inviteCodeOf(url: string): string | null {
  RE.lastIndex = 0;
  const m = new RegExp(RE.source, "i").exec(url);
  return m ? m[1].toUpperCase() : null;
}

type Entry = { status: "loading" | "ok" | "invalid"; info?: InviteInfo; error?: string; at: number };

interface Invites {
  byCode: Record<string, Entry>;
  load(code: string): void;
  /** Joins and returns where to go. */
  join(code: string): Promise<{ serverId: string; channelId?: string }>;
}

export const useInvites = create<Invites>()((set, get) => ({
  byCode: {},

  load(code) {
    const cur = get().byCode[code];
    if (cur && (cur.status === "loading" || Date.now() - cur.at < 60_000)) return;
    const b = useChat.getState().backend;
    if (!b) return;
    set((s) => ({ byCode: { ...s.byCode, [code]: { status: "loading", info: cur?.info, at: Date.now() } } }));
    b.inviteInfo(code)
      .then((info) => set((s) => ({ byCode: { ...s.byCode, [code]: { status: "ok", info, at: Date.now() } } })))
      .catch((e) =>
        set((s) => ({ byCode: { ...s.byCode, [code]: { status: "invalid", error: e instanceof Error ? e.message : "This invite is invalid or has expired.", at: Date.now() } } }))
      );
  },

  async join(code) {
    const chat = useChat.getState();
    const b = chat.backend;
    if (!b) throw new Error("Not signed in");
    const known = get().byCode[code]?.info?.serverId;
    if (known && chat.servers.some((s) => s.id === known)) return { serverId: known };
    const r = await b.joinInvite(code);
    const serverId = r.serverId || known || "";
    await useChat.getState().loadServers();
    if (serverId) {
      useChat.getState().selectServer(serverId);
      await useChat.getState().loadChannels(serverId, true);
    }
    return { serverId, channelId: r.channelId };
  },
}));

/** Where to land in a server: the invite's channel, or its first text channel. */
export function landingChannel(serverId: string, preferred?: string): string | undefined {
  const list = useChat.getState().channels[serverId] ?? [];
  if (preferred && list.some((c) => c.id === preferred)) return preferred;
  return list.find((c) => c.kind === "text")?.id;
}
