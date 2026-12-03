import { create } from "zustand";

interface ToastStore {
  text: string | null;
  seq: number;
  show(text: string): void;
  hide(): void;
}

let timer: ReturnType<typeof setTimeout> | null = null;

export const useToast = create<ToastStore>()((set) => ({
  text: null,
  seq: 0,
  show(text) {
    if (timer) clearTimeout(timer);
    set((s) => ({ text, seq: s.seq + 1 }));
    timer = setTimeout(() => set({ text: null }), 2200);
  },
  hide() {
    set({ text: null });
  },
}));

export const toast = (text: string) => useToast.getState().show(text);
