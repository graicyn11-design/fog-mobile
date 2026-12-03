// Color themes: Flackle dark (default), pure black for OLED screens, and light.
// The red accent and near-black background come from the app icon.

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
}

export const themes = {
  dark: {
    name: "Dark",
    dark: true,
    bg: "#16161b",
    surface: "#111115",
    surfaceAlt: "#1f1f26",
    rail: "#0b0b0e",
    border: "#26262e",
    text: "#ececf1",
    textMuted: "#a5a5b2",
    textFaint: "#6c6c79",
    accent: "#f83c3c",
    onAccent: "#ffffff",
    danger: "#ff5d5d",
    success: "#3ecf8e",
    warning: "#f5b84a",
    mention: "rgba(245,184,74,0.12)",
  },
  black: {
    name: "Black",
    dark: true,
    bg: "#000000",
    surface: "#000000",
    surfaceAlt: "#141416",
    rail: "#000000",
    border: "#1f1f23",
    text: "#f2f2f2",
    textMuted: "#a0a0a6",
    textFaint: "#66666c",
    accent: "#f83c3c",
    onAccent: "#ffffff",
    danger: "#ff5d5d",
    success: "#3ecf8e",
    warning: "#f5b84a",
    mention: "rgba(245,184,74,0.12)",
  },
  light: {
    name: "Light",
    dark: false,
    bg: "#f7f7f9",
    surface: "#ffffff",
    surfaceAlt: "#ededf1",
    rail: "#e6e6ec",
    border: "#dcdce3",
    text: "#141418",
    textMuted: "#55555f",
    textFaint: "#8d8d98",
    accent: "#e5282e",
    onAccent: "#ffffff",
    danger: "#d32f2f",
    success: "#16a06c",
    warning: "#c98512",
    mention: "rgba(255,190,40,0.18)",
  },
} satisfies Record<string, Palette>;

export type ThemeId = keyof typeof themes;
export const themeIds = Object.keys(themes) as ThemeId[];
