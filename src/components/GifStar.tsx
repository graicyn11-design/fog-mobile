// The star on a GIF, like Discord's: tap to save it to your GIFs (or remove it).

import { Pressable } from "react-native";

import type { Gif } from "../lib/flackle/types";
import { useIsSaved, useSavedGifs } from "../lib/savedGifs";
import { Icon } from "./ui";

export function GifStar({ gif, size = 30, style }: { gif: Gif; size?: number; style?: object }) {
  const saved = useIsSaved(gif.url);
  const toggle = useSavedGifs((s) => s.toggle);
  return (
    <Pressable
      onPress={() => toggle(gif)}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={saved ? "Remove from your GIFs" : "Save to your GIFs"}
      accessibilityState={{ selected: saved }}
      style={({ pressed }) => [
        { width: size, height: size, borderRadius: size / 2, backgroundColor: "rgba(0,0,0,0.55)", alignItems: "center", justifyContent: "center", opacity: pressed ? 0.7 : 1 },
        style,
      ]}
    >
      <Icon name={saved ? "star" : "star-outline"} size={Math.round(size * 0.58)} color={saved ? "#f5c542" : "#fff"} />
    </Pressable>
  );
}
