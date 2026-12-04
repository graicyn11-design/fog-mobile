// Link previews under a message (Discord-style embeds), with YouTube videos that play in the chat.

import { Image } from "expo-image";
import { useState } from "react";
import { Linking, Platform, Pressable, Text, View } from "react-native";
import WebView from "react-native-webview";

import type { Message } from "../lib/flackle/types";
import { previewLinks, useLinkPreview, youtubeStartOf, type LinkEmbed } from "../lib/linkPreview";
import type { Theme } from "../lib/theme/useTheme";
import { Icon } from "./ui";

const open = (url?: string) => url && Linking.openURL(url).catch(() => {});

/** YouTube's own player, loaded as if from flackle.com (YouTube needs a site to play embeds). */
function YouTubePlayer({ id, start, width }: { id: string; start?: number; width: number }) {
  const src = `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&playsinline=1&rel=0&modestbranding=1${start ? `&start=${start}` : ""}`;
  const html = `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{margin:0;padding:0;background:#000;height:100%;overflow:hidden}iframe{position:absolute;inset:0;border:0;width:100%;height:100%}</style></head><body><iframe src="${src}" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe></body></html>`;
  return (
    <View style={{ width, height: Math.round((width * 9) / 16), borderRadius: 8, overflow: "hidden", backgroundColor: "#000" }}>
      <WebView
        source={{ html, baseUrl: "https://flackle.com/" }}
        allowsInlineMediaPlayback
        mediaPlaybackRequiresUserAction={false}
        allowsFullscreenVideo
        javaScriptEnabled
        domStorageEnabled
        setSupportMultipleWindows={false}
        originWhitelist={["*"]}
        onShouldStartLoadWithRequest={(r) => {
          // "Watch on YouTube" and other links open in the YouTube app or browser.
          if (r.isTopFrame === false || r.url.startsWith("about:") || r.url.startsWith("https://flackle.com/") || r.url.includes("youtube-nocookie.com/embed")) return true;
          open(r.url);
          return false;
        }}
        style={{ flex: 1, backgroundColor: "#000" }}
      />
    </View>
  );
}

function EmbedCard({ e, t, maxWidth }: { e: LinkEmbed; t: Theme; maxWidth: number }) {
  const [playing, setPlaying] = useState(false);
  const width = Math.min(maxWidth, 432);
  const inner = width - 4 - 24;
  const big = e.youtubeId || (e.imageUrl && !e.thumbnailUrl);
  const picture = e.imageUrl ?? e.thumbnailUrl;
  return (
    <View style={{ flexDirection: "row", width, marginTop: t.s(6), borderRadius: 8, overflow: "hidden", backgroundColor: t.c.surface, borderWidth: 1, borderColor: t.c.border }}>
      <View style={{ width: 4, backgroundColor: e.color ?? t.c.border }} />
      <View style={{ flex: 1, padding: 12, gap: 6 }}>
        <View style={{ flexDirection: "row", gap: 10 }}>
          <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
            {e.provider ? (
              <Text style={{ color: t.c.textMuted, fontSize: t.f(12) }} onPress={e.providerUrl ? () => open(e.providerUrl) : undefined} numberOfLines={1}>
                {e.provider}
              </Text>
            ) : null}
            {e.author ? (
              <Text style={{ color: t.c.text, fontSize: t.f(13), fontWeight: "700" }} onPress={e.authorUrl ? () => open(e.authorUrl) : undefined} numberOfLines={1}>
                {e.author}
              </Text>
            ) : null}
            {e.title ? (
              <Text style={{ color: e.titleUrl ? t.c.accent : t.c.text, fontSize: t.f(14.5), fontWeight: "700" }} onPress={() => open(e.titleUrl ?? e.url)} numberOfLines={3} accessibilityRole="link">
                {e.title}
              </Text>
            ) : null}
            {e.description && !e.youtubeId ? (
              <Text style={{ color: t.c.textMuted, fontSize: t.f(13), lineHeight: t.f(18) }} numberOfLines={4}>
                {e.description}
              </Text>
            ) : null}
          </View>
          {!big && e.thumbnailUrl ? <Image source={{ uri: e.thumbnailUrl }} style={{ width: 72, height: 72, borderRadius: 6 }} contentFit="cover" /> : null}
        </View>
        {e.youtubeId ? (
          playing && Platform.OS !== "web" ? (
            <YouTubePlayer id={e.youtubeId} start={youtubeStartOf(e.url)} width={inner} />
          ) : (
            <Pressable
              onPress={() => (Platform.OS === "web" ? open(e.titleUrl ?? e.url) : setPlaying(true))}
              accessibilityRole="button"
              accessibilityLabel={`Play ${e.title ?? "video"}`}
              style={{ width: inner, height: Math.round((inner * 9) / 16), borderRadius: 8, overflow: "hidden", backgroundColor: "#000", alignItems: "center", justifyContent: "center" }}
            >
              {picture ? <Image source={{ uri: picture }} style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0 }} contentFit="cover" /> : null}
              <View style={{ width: 64, height: 44, borderRadius: 12, backgroundColor: "rgba(0,0,0,0.7)", alignItems: "center", justifyContent: "center" }}>
                <Icon name="play" size={26} color="#fff" />
              </View>
            </Pressable>
          )
        ) : big && picture ? (
          <Pressable onPress={() => open(e.titleUrl ?? e.url)} accessibilityRole="link">
            <Image source={{ uri: picture }} style={{ width: inner, height: Math.round(inner * 0.56), borderRadius: 6 }} contentFit="cover" />
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

function LinkEmbed1({ url, known, t, maxWidth }: { url: string; known?: LinkEmbed; t: Theme; maxWidth: number }) {
  const e = useLinkPreview(url, known);
  if (!e) return null;
  return <EmbedCard e={e} t={t} maxWidth={maxWidth} />;
}

/** Previews for the links in a message (up to three). */
export function LinkEmbeds({ m, t, maxWidth }: { m: Message; t: Theme; maxWidth: number }) {
  if (m.pending || m.deleted || !m.content) return null;
  const urls = previewLinks(m.content);
  if (!urls.length) return null;
  const given = m.linkEmbeds ?? [];
  return (
    <>
      {urls.map((u) => (
        <LinkEmbed1 key={u} url={u} known={given.find((e) => e.url === u || e.titleUrl === u)} t={t} maxWidth={maxWidth} />
      ))}
    </>
  );
}
