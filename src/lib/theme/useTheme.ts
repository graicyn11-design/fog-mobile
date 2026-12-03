// Theme + sizing in one hook. Sizes scale with the screen so the same layout reads well on a
// small phone, a large phone, and a tablet, and they also respect the phone's text-size setting.

import { useMemo } from "react";
import { PixelRatio, useColorScheme, useWindowDimensions } from "react-native";

import { useSettings } from "../settings";
import { themes, type Palette } from "./themes";

export interface Theme {
  c: Palette;
  /** Scales a spacing / icon size for this screen width. */
  s: (n: number) => number;
  /** Scales a font size; also follows the message-text-size setting when `body` is true. */
  f: (n: number, body?: boolean) => number;
  width: number;
  height: number;
  /** Tablet or a phone in landscape: list and chat side by side. */
  wide: boolean;
  compact: boolean;
}

const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

export function useTheme(): Theme {
  const { width, height } = useWindowDimensions();
  const scheme = useColorScheme();
  const themeId = useSettings((s) => s.theme);
  const followSystem = useSettings((s) => s.followSystem);
  const lightTheme = useSettings((s) => s.lightTheme);
  const textSize = useSettings((s) => s.textSize);
  const compact = useSettings((s) => s.compact);

  return useMemo(() => {
    const id = followSystem && scheme === "light" ? lightTheme : themeId;
    const c = themes[id] ?? themes.dark;
    // 390pt is a typical phone width. Small phones shrink a little, big ones grow a little,
    // tablets stay at 1:1 and use the extra room for a split layout instead.
    const shortSide = Math.min(width, height);
    const k = shortSide >= 600 ? 1.05 : clamp(shortSide / 390, 0.88, 1.12);
    const round = (n: number) => PixelRatio.roundToNearestPixel(n);
    return {
      c,
      s: (n: number) => round(n * k),
      f: (n: number, body = false) => round(n * k * (body ? textSize / 15 : 1)),
      width,
      height,
      wide: width >= 720,
      compact,
    };
  }, [width, height, scheme, themeId, followSystem, lightTheme, textSize, compact]);
}
