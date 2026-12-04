// Emoji + GIF sheet for the composer. Emoji go into the message; tapping a GIF sends it.

import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, FlatList, Keyboard, Modal, Pressable, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useAuth } from "../lib/auth";
import { GifsNotSetUp } from "../lib/flackle/gifs";
import type { Gif } from "../lib/flackle/types";
import { useSavedGifs } from "../lib/savedGifs";
import { useChat } from "../lib/store";
import { useTheme } from "../lib/theme/useTheme";
import { EmojiGrid } from "./EmojiPicker";
import { GifStar } from "./GifStar";
import { Button, EmptyState, Icon } from "./ui";
import { pluginOn } from "../lib/fog";

export type ExpressionTab = "emoji" | "gif";

function GifPanel({ onPick, width }: { onPick: (g: Gif) => void; width: number }) {
  const t = useTheme();
  const router = useRouter();
  const backend = useChat((s) => s.backend);
  const mode = useAuth((s) => s.mode);
  const [q, setQ] = useState("");
  const [gifs, setGifs] = useState<Gif[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<"setup" | "failed" | null>(null);
  const [showSaved, setShowSaved] = useState(false);
  const saved = useSavedGifs((s) => s.list);
  const savedLoading = useSavedGifs((s) => s.loading);
  const loadSaved = useSavedGifs((s) => s.load);
  const seq = useRef(0);

  useEffect(() => {
    loadSaved(true);
  }, [backend]); // eslint-disable-line react-hooks/exhaustive-deps

  // Search as you type (debounced); an empty box shows trending GIFs.
  useEffect(() => {
    if (!backend) return;
    const mine = ++seq.current;
    setLoading(true);
    const timer = setTimeout(() => {
      backend
        .gifs(q)
        .then((list) => {
          if (mine !== seq.current) return;
          setGifs(list);
          setError(null);
        })
        .catch((e) => mine === seq.current && setError(e instanceof GifsNotSetUp ? "setup" : "failed"))
        .finally(() => mine === seq.current && setLoading(false));
    }, q ? 350 : 0);
    return () => clearTimeout(timer);
  }, [q, backend]);

  const savedShown = q.trim() ? saved.filter((g) => g.url.toLowerCase().includes(q.trim().toLowerCase())) : saved;
  const data = showSaved ? savedShown : gifs;
  const busy = showSaved ? savedLoading : loading;
  const cols = width >= 520 ? 3 : 2;
  const gap = 6;
  const cell = Math.floor((width - 24 - gap * (cols - 1)) / cols);

  return (
    <View style={{ flex: 1 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: t.s(8), marginHorizontal: 12, marginBottom: t.s(8), backgroundColor: t.c.surfaceAlt, borderRadius: t.s(12), paddingHorizontal: t.s(12), minHeight: t.s(40) }}>
        <Icon name="search" size={17} color={t.c.textFaint} />
        <TextInput
          value={q}
          onChangeText={(v) => {
            setQ(v);
            if (v) setShowSaved(false);
          }}
          placeholder="Search GIFs"
          placeholderTextColor={t.c.textFaint}
          style={{ flex: 1, color: t.c.text, fontSize: t.f(15), paddingVertical: t.s(8) }}
          autoCorrect={false}
          returnKeyType="search"
          clearButtonMode="while-editing"
        />
        {busy ? <ActivityIndicator size="small" color={t.c.textMuted} /> : null}
      </View>
      <View style={{ flexDirection: "row", gap: t.s(8), marginHorizontal: 12, marginBottom: t.s(8) }}>
        {[
          { id: false, label: q ? "Results" : "Trending", icon: q ? "search" : "trending-up" },
          { id: true, label: saved.length ? `Saved · ${saved.length}` : "Saved", icon: "star" },
        ].map((c) => (
          <Pressable
            key={String(c.id)}
            onPress={() => setShowSaved(c.id)}
            accessibilityRole="tab"
            accessibilityState={{ selected: showSaved === c.id }}
            style={{
              flexDirection: "row", alignItems: "center", gap: t.s(5), paddingHorizontal: t.s(12), height: t.s(30), borderRadius: t.s(15),
              backgroundColor: showSaved === c.id ? t.c.accent + "33" : t.c.surfaceAlt, borderWidth: 1, borderColor: showSaved === c.id ? t.c.accent : "transparent",
            }}
          >
            <Icon name={c.icon as any} size={14} color={c.id ? "#f5c542" : t.c.textMuted} />
            <Text style={{ color: showSaved === c.id ? t.c.text : t.c.textMuted, fontSize: t.f(13), fontWeight: "700" }}>{c.label}</Text>
          </Pressable>
        ))}
      </View>
      {showSaved && !savedLoading && !savedShown.length ? (
        <EmptyState icon="star-outline" title="No saved GIFs yet" body="Tap the star on any GIF, here or in a chat, to keep it for later." />
      ) : !showSaved && error === "setup" ? (
        <EmptyState icon="images-outline" title="GIFs need a quick setup" body="Search for a GIF once on flackle.com inside the app, and GIF search will work here.">
          {mode === "live" ? <Button title="Set it up" icon="construct-outline" onPress={() => router.push("/teach")} /> : null}
        </EmptyState>
      ) : !showSaved && error === "failed" ? (
        <EmptyState icon="cloud-offline-outline" title="Couldn't load GIFs" body="Check your connection and try again." />
      ) : !showSaved && !loading && !gifs.length ? (
        <EmptyState icon="images-outline" title="No GIFs found" />
      ) : (
        <FlatList
          data={data}
          key={`${cols}-${showSaved}`}
          numColumns={cols}
          keyExtractor={(g, i) => g.id + i}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingHorizontal: 12, paddingBottom: t.s(16), gap }}
          columnWrapperStyle={{ gap }}
          renderItem={({ item }) => (
            <View>
              <Pressable onPress={() => onPick(item)} accessibilityLabel="Send GIF" style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}>
                <Image
                  source={{ uri: item.preview }}
                  autoplay
                  style={{ width: cell, height: Math.round(cell * 0.75), borderRadius: t.s(8), backgroundColor: t.c.surfaceAlt }}
                  contentFit="cover"
                  recyclingKey={item.id}
                />
              </Pressable>
              <GifStar gif={item} size={28} style={{ position: "absolute", top: 5, right: 5 }} />
            </View>
          )}
        />
      )}
    </View>
  );
}

export function ExpressionSheet({
  visible, initialTab, onClose, onEmoji, onGif,
}: {
  visible: boolean;
  initialTab: ExpressionTab;
  onClose: () => void;
  onEmoji: (e: string) => void;
  onGif: (g: Gif) => void;
}) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const [tab, setTab] = useState<ExpressionTab>(initialTab);
  const width = Math.min(t.width, 640);

  useEffect(() => {
    if (visible) {
      setTab(initialTab);
      Keyboard.dismiss();
    }
  }, [visible, initialTab]);

  const TabButton = ({ id, label }: { id: ExpressionTab; label: string }) => (
    <Pressable
      onPress={() => setTab(id)}
      accessibilityRole="tab"
      accessibilityState={{ selected: tab === id }}
      style={{ paddingHorizontal: t.s(16), paddingVertical: t.s(7), borderRadius: t.s(16), backgroundColor: tab === id ? t.c.surfaceAlt : "transparent" }}
    >
      <Text style={{ color: tab === id ? t.c.text : t.c.textMuted, fontSize: t.f(14), fontWeight: "700" }}>{label}</Text>
    </Pressable>
  );

  return (
    <Modal visible={visible} transparent animationType={pluginOn("reduceMotion") ? "none" : "slide"} onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <Pressable style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.4)" }} onPress={onClose} accessibilityLabel="Close" />
      <View
        style={{
          height: Math.min(t.height * 0.62, 560), backgroundColor: t.c.surface, borderTopLeftRadius: t.s(18), borderTopRightRadius: t.s(18),
          paddingBottom: insets.bottom, width: "100%", maxWidth: 640, alignSelf: "center",
        }}
      >
        <View style={{ alignSelf: "center", width: t.s(38), height: 4, borderRadius: 2, backgroundColor: t.c.border, marginTop: t.s(8) }} />
        <View style={{ flexDirection: "row", justifyContent: "center", gap: t.s(6), paddingVertical: t.s(8) }}>
          <TabButton id="emoji" label="Emoji" />
          <TabButton id="gif" label="GIFs" />
        </View>
        {visible ? (
          tab === "emoji" ? (
            <EmojiGrid width={width} onPick={onEmoji} custom />
          ) : (
            <GifPanel
              width={width}
              onPick={(g) => {
                onClose();
                onGif(g);
              }}
            />
          )
        ) : null}
      </View>
    </Modal>
  );
}
