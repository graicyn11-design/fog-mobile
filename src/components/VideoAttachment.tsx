// Videos in messages, like Discord: a preview with a play button that plays right in the chat,
// with controls and a full-screen button. GIF-style videos (KLIPY, Tenor, Giphy) play on their
// own, muted and looping, like a GIF.

import { Image } from "expo-image";
import { useVideoPlayer, VideoView } from "expo-video";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";

import type { Theme } from "../lib/theme/useTheme";
import { Icon } from "./ui";

const GIF_HOSTS = /(klipy|tenor|giphy)\.com\//i;
export const isGifVideo = (url: string) => GIF_HOSTS.test(url);

function Player({ url, width, height, gif, radius }: { url: string; width: number; height: number; gif: boolean; radius: number }) {
  const player = useVideoPlayer(url, (p) => {
    p.loop = gif;
    p.muted = gif;
    p.play();
  });
  return (
    <VideoView
      player={player}
      style={{ width, height, borderRadius: radius, backgroundColor: "#000", overflow: "hidden" }}
      nativeControls={!gif}
      fullscreenOptions={{ enable: !gif }}
      contentFit={gif ? "cover" : "contain"}
    />
  );
}

export function VideoAttachment({
  url, poster, name, width, height, maxWidth, t, radius, hidden,
}: {
  url: string;
  poster?: string;
  name?: string;
  width?: number;
  height?: number;
  maxWidth: number;
  t: Theme;
  radius?: number;
  /** Fog Client Text-Only Mode: a chip until tapped. */
  hidden?: boolean;
}) {
  const gif = isGifVideo(url);
  const [playing, setPlaying] = useState(gif && !hidden);
  const ratio = width && height ? width / height : gif ? 1 : 16 / 9;
  const w = Math.min(maxWidth, 320);
  const h = Math.min(w / ratio, w * 1.3);
  const r = radius ?? t.s(10);

  if (playing) return <View style={{ marginTop: t.s(4) }}><Player url={url} width={w} height={h} gif={gif} radius={r} /></View>;

  return (
    <Pressable
      onPress={() => setPlaying(true)}
      accessibilityRole="button"
      accessibilityLabel={`Play video${name ? ` ${name}` : ""}`}
      style={{ marginTop: t.s(4), width: w, height: hidden ? undefined : h, borderRadius: r, backgroundColor: hidden ? t.c.surfaceAlt : "#000", overflow: "hidden", alignItems: "center", justifyContent: "center", padding: hidden ? t.s(10) : 0, alignSelf: "flex-start" }}
    >
      {poster && !hidden ? <Image source={{ uri: poster }} style={{ position: "absolute", width: "100%", height: "100%" }} contentFit="cover" /> : null}
      {hidden ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: t.s(6) }}>
          <Icon name="videocam-outline" size={16} color={t.c.textMuted} />
          <Text style={{ color: t.c.textMuted, fontSize: t.f(13), fontWeight: "600" }}>{name ?? "Video"}</Text>
        </View>
      ) : (
        <>
          <View style={{ width: t.s(54), height: t.s(54), borderRadius: t.s(27), backgroundColor: "rgba(0,0,0,0.6)", alignItems: "center", justifyContent: "center" }}>
            <Icon name="play" size={28} color="#fff" style={{ marginLeft: 3 }} />
          </View>
          {name ? (
            <Text style={{ position: "absolute", left: t.s(10), bottom: t.s(8), right: t.s(10), color: "#fff", fontSize: t.f(12), fontWeight: "600", textShadowColor: "#000", textShadowRadius: 4 }} numberOfLines={1}>
              {name}
            </Text>
          ) : null}
        </>
      )}
    </Pressable>
  );
}
