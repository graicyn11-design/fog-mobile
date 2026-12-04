// Flackle's custom emoji (including animated ones). In message text they're written
// <:name:id>; the picture lives on Flackle's CDN under the id. Your own packs are loaded so the
// composer can offer them.

import { create } from "zustand";

import type { Id } from "./flackle/types";
import { useChat } from "./store";

export const CUSTOM_EMOJI = /<a?:([\w~-]+):(\d{5,})>/;
export const CUSTOM_EMOJI_G = /<a?:([\w~-]+):(\d{5,})>/g;

export interface CustomEmoji {
  id: Id;
  name: string;
  url: string;
  pack: string;
}

export const useCustomEmoji = create<{ list: CustomEmoji[]; byId: Record<Id, CustomEmoji>; load(): Promise<void> }>()((set) => ({
  list: [],
  byId: {},
  async load() {
    const b = useChat.getState().backend;
    if (!b?.customEmojis) return;
    try {
      const list = await b.customEmojis();
      set({ list, byId: Object.fromEntries(list.map((e) => [e.id, e])) });
    } catch {}
  },
}));

/** The picture for a custom emoji id (animated ones animate). */
export function emojiUrl(id: Id): string {
  return useCustomEmoji.getState().byId[id]?.url ?? `https://cdn.flackle.com/emojis/${id}`;
}

/** How a custom emoji is written in a message. */
export const emojiToken = (e: { name: string; id: Id }) => `<:${e.name}:${e.id}>`;

useChat.subscribe((s, prev) => {
  if (s.backend === prev.backend) return;
  useCustomEmoji.setState({ list: [], byId: {} });
  if (s.backend) setTimeout(() => void useCustomEmoji.getState().load(), 2000);
});
