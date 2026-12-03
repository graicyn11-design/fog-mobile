// Your saved (starred) GIFs, shared by the GIF picker, GIFs in messages and the full-screen viewer.
// Changes show right away and are undone if Flackle refuses them.

import { create } from "zustand";

import type { Gif } from "./flackle/types";
import { useChat } from "./store";
import { toast } from "./toast";

interface SavedGifs {
  list: Gif[];
  loaded: boolean;
  loading: boolean;
  load(force?: boolean): Promise<void>;
  toggle(gif: Gif): void;
}

export const isGifUrl = (url: string) => /\.gif(\?|$)|klipy\.com|tenor\.com|giphy\.com|image\/gif/i.test(url);

/** A GIF from a message (only the link is known). */
export const gifFromUrl = (url: string, width?: number, height?: number): Gif => ({ id: url, url, preview: url, width, height });

export const useSavedGifs = create<SavedGifs>()((set, get) => ({
  list: [],
  loaded: false,
  loading: false,

  async load(force) {
    const b = useChat.getState().backend;
    if (!b || get().loading || (get().loaded && !force)) return;
    set({ loading: true });
    try {
      set({ list: await b.savedGifs(), loaded: true });
    } catch {
      // Keep what we have; the picker shows an empty state.
    } finally {
      set({ loading: false });
    }
  },

  toggle(gif) {
    const b = useChat.getState().backend;
    if (!b) return;
    const before = get().list;
    const existing = before.find((g) => g.url === gif.url);
    const on = !existing;
    set({ list: on ? [{ ...gif, id: gif.url, folderId: null }, ...before] : before.filter((g) => g.url !== gif.url) });
    toast(on ? "Saved to your GIFs" : "Removed from your GIFs");
    b.saveGif(existing ?? { ...gif, folderId: null }, on).catch(() => {
      set({ list: before });
      toast(on ? "Couldn't save that GIF" : "Couldn't remove that GIF");
    });
  },
}));

export const useIsSaved = (url: string) => useSavedGifs((s) => s.list.some((g) => g.url === url));
