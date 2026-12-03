// Color themes. Each one is a full palette, so switching is instant and nothing is left unstyled.

export interface Palette {
  name: string;
  dark: boolean;
  bg: string; // chat background
  surface: string; // lists, headers, tab bar
  surfaceAlt: string; // inputs, cards, pressed rows
  rail: string; // server rail
  border: string;
  text: string;
  textMuted: string;
  textFaint: string;
  accent: string;
  onAccent: string;
  danger: string;
  success: string;
  warning: string;
  mention: string; // tint behind messages that mention you
  deleted: string; // tint behind messages kept by the message logger
}

const dark = (p: Omit<Palette, "dark" | "danger" | "success" | "warning"> & Partial<Palette>): Palette => ({
  dark: true,
  danger: "#ef5a5f",
  success: "#3ecf8e",
  warning: "#f5b84a",
  ...p,
});

export const themes = {
  fog: dark({
    name: "Fog",
    bg: "#111318",
    surface: "#16181e",
    surfaceAlt: "#1f222a",
    rail: "#0c0d11",
    border: "#262a33",
    text: "#e9ebf0",
    textMuted: "#a2a8b5",
    textFaint: "#6c7280",
    accent: "#8ea2ff",
    onAccent: "#0d1020",
    mention: "rgba(245,184,74,0.12)",
    deleted: "rgba(239,90,95,0.10)",
  }),
  amoled: dark({
    name: "AMOLED",
    bg: "#000000",
    surface: "#000000",
    surfaceAlt: "#121212",
    rail: "#000000",
    border: "#1d1d1d",
    text: "#f2f2f2",
    textMuted: "#a0a0a0",
    textFaint: "#666666",
    accent: "#ffffff",
    onAccent: "#000000",
    mention: "rgba(255,255,255,0.08)",
    deleted: "rgba(239,90,95,0.12)",
  }),
  midnight: dark({
    name: "Midnight",
    bg: "#14112a",
    surface: "#191533",
    surfaceAlt: "#241e45",
    rail: "#0e0b1f",
    border: "#2d2655",
    text: "#ece8ff",
    textMuted: "#aaa2d6",
    textFaint: "#6f689a",
    accent: "#b18cff",
    onAccent: "#170f2e",
    mention: "rgba(245,197,66,0.13)",
    deleted: "rgba(255,105,125,0.12)",
  }),
  forest: dark({
    name: "Forest Mist",
    bg: "#101713",
    surface: "#141d18",
    surfaceAlt: "#1c2821",
    rail: "#0b100d",
    border: "#243329",
    text: "#e4eee7",
    textMuted: "#9db3a4",
    textFaint: "#62786a",
    accent: "#8fd19e",
    onAccent: "#0b1a10",
    mention: "rgba(240,200,90,0.12)",
    deleted: "rgba(239,90,95,0.11)",
  }),
  ember: dark({
    name: "Ember",
    bg: "#17110f",
    surface: "#1d1512",
    surfaceAlt: "#2a1e19",
    rail: "#100b09",
    border: "#36261f",
    text: "#f6ebe5",
    textMuted: "#c3a99c",
    textFaint: "#84695c",
    accent: "#ff9a5c",
    onAccent: "#241005",
    mention: "rgba(255,206,92,0.13)",
    deleted: "rgba(255,90,90,0.12)",
  }),
  sakura: dark({
    name: "Sakura",
    bg: "#1a1418",
    surface: "#20181e",
    surfaceAlt: "#2c2129",
    rail: "#120d11",
    border: "#3a2b36",
    text: "#f7e9f1",
    textMuted: "#c9a7bb",
    textFaint: "#8a6b7d",
    accent: "#ff9ccb",
    onAccent: "#2a0d1b",
    mention: "rgba(255,214,120,0.12)",
    deleted: "rgba(255,95,110,0.12)",
  }),
  ocean: dark({
    name: "Deep Ocean",
    bg: "#0c1520",
    surface: "#0f1a27",
    surfaceAlt: "#162435",
    rail: "#080f17",
    border: "#1d2f44",
    text: "#e3f0fb",
    textMuted: "#93acc4",
    textFaint: "#5b7590",
    accent: "#4fd1e8",
    onAccent: "#04161c",
    mention: "rgba(240,200,90,0.12)",
    deleted: "rgba(239,90,95,0.12)",
  }),
  arctic: {
    name: "Arctic (light)",
    dark: false,
    bg: "#f6f8fb",
    surface: "#ffffff",
    surfaceAlt: "#eceff5",
    rail: "#e3e8f0",
    border: "#d9dee7",
    text: "#141821",
    textMuted: "#4f5869",
    textFaint: "#8a93a3",
    accent: "#2f6fec",
    onAccent: "#ffffff",
    danger: "#d93a40",
    success: "#16a06c",
    warning: "#c98512",
    mention: "rgba(255,190,40,0.18)",
    deleted: "rgba(217,58,64,0.09)",
  },
  paper: {
    name: "Paper (light)",
    dark: false,
    bg: "#fbf8f3",
    surface: "#fffdf9",
    surfaceAlt: "#f1ece3",
    rail: "#ece5d9",
    border: "#e2d9cb",
    text: "#221d16",
    textMuted: "#5f5546",
    textFaint: "#988c79",
    accent: "#b0552b",
    onAccent: "#ffffff",
    danger: "#c4373c",
    success: "#2f8a5a",
    warning: "#b37612",
    mention: "rgba(230,170,40,0.18)",
    deleted: "rgba(196,55,60,0.09)",
  },
} satisfies Record<string, Palette>;

export type ThemeId = keyof typeof themes;
export const themeIds = Object.keys(themes) as ThemeId[];
