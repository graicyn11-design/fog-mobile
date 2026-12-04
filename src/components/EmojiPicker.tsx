// Emoji picker for reactions: recent picks first, then categories. Recents are remembered.

import AsyncStorage from "@react-native-async-storage/async-storage";
import { Image } from "expo-image";
import { useEffect, useState } from "react";
import { Modal, Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useTheme } from "../lib/theme/useTheme";
import { pluginOn } from "../lib/fog";
import { useEmojiPacks } from "../lib/account";
import { CUSTOM_EMOJI, emojiToken, emojiUrl, useCustomEmoji } from "../lib/customEmoji";

export const QUICK = ["👍", "❤️", "😂", "😮", "😢", "🔥"];

const CATEGORIES: [string, string][] = [
  ["Smileys", "😀 😃 😄 😁 😆 🥹 😅 😂 🤣 🥲 😊 😇 🙂 🙃 😉 😌 😍 🥰 😘 😋 😛 😜 🤪 🤨 🧐 🤓 😎 🥳 😏 😒 😞 😔 😟 😕 🙁 😣 😖 😫 😩 🥺 😢 😭 😤 😠 😡 🤯 😳 🥵 🥶 😱 😨 😰 😥 😓 🤗 🤔 🫡 🤭 🫢 🤫 🤥 😶 😐 😑 😬 🙄 😯 😦 😧 😮 😲 🥱 😴 🤤 😪 😵 🫠 🤐 🥴 🤢 🤮 🤧 😷 🤒 🤕 🤑 🤠 😈 👻 💀 🤡 💩 👽 🤖"],
  ["Gestures", "👍 👎 👏 🙌 🫶 👐 🤲 🤝 🙏 ✌️ 🤞 🫰 🤟 🤘 👌 🤌 🤏 👈 👉 👆 👇 ☝️ ✋ 🤚 🖐️ 🖖 👋 🤙 💪 🫡 👀 🧠 🫀 👂 👃"],
  ["Hearts", "❤️ 🧡 💛 💚 💙 🩵 💜 🤎 🖤 🩶 🤍 💔 ❣️ 💕 💞 💓 💗 💖 💘 💝 💟 ✨ ⭐ 🌟 💫 🔥 💯 💢 💥 💦 💨 🎉 🎊"],
  ["Animals & nature", "🐶 🐱 🐭 🐹 🐰 🦊 🐻 🐼 🐨 🐯 🦁 🐮 🐷 🐸 🐵 🐔 🐧 🐦 🦆 🦉 🦇 🐺 🐴 🦄 🐝 🦋 🐌 🐞 🐢 🐍 🐙 🦑 🐠 🐬 🐳 🦈 🌵 🌲 🌴 🌱 🍀 🍁 🍄 🌸 🌻 🌙 ☀️ ☁️ 🌧️ ⛈️ ❄️ 🌈 🌊"],
  ["Food", "🍏 🍎 🍐 🍊 🍋 🍌 🍉 🍇 🍓 🫐 🍒 🍑 🥭 🍍 🥥 🥝 🍅 🥑 🌶️ 🌽 🥕 🥐 🍞 🧀 🥚 🍳 🥞 🧇 🥓 🍔 🍟 🍕 🌭 🌮 🌯 🍜 🍣 🍱 🍩 🍪 🎂 🍰 🧁 🍫 🍿 ☕ 🍵 🧋 🥤 🍺 🍷 💧"],
  ["Activities & objects", "⚽ 🏀 🏈 ⚾ 🎾 🏐 🎱 🏓 🎯 🎮 🕹️ 🎲 🧩 🎨 🎬 🎤 🎧 🎸 🎹 🥁 🎺 🏆 🥇 🚀 ✈️ 🚗 🚲 ⏰ 💡 📱 💻 ⌨️ 📷 🎁 📌 📎 ✏️ 📝 📚 🔒 🔑 💰 🧸"],
  ["Symbols", "✅ ☑️ ✔️ ❌ ❎ ➕ ➖ ❓ ❗ ‼️ ⁉️ 💤 🆗 🆒 🆕 🆙 🔝 ⚠️ 🚫 ⛔ 🔴 🟠 🟡 🟢 🔵 🟣 ⚫ ⚪ 🔺 🔻 ▶️ ⏸️ 🔁 💬 💭 🗨️ 👁️‍🗨️"],
];

const RECENT_KEY = "flackle.recentEmoji.v1";

export async function rememberEmoji(e: string) {
  try {
    const cur: string[] = JSON.parse((await AsyncStorage.getItem(RECENT_KEY)) || "[]");
    await AsyncStorage.setItem(RECENT_KEY, JSON.stringify([e, ...cur.filter((x) => x !== e)].slice(0, 24)));
  } catch {}
}

/** Scrollable emoji grid (recent first). Used by the reaction picker and the composer sheet. */
export function EmojiGrid({ onPick, width, custom = false }: { onPick: (e: string) => void; width: number; custom?: boolean }) {
  const t = useTheme();
  const [recent, setRecent] = useState<string[]>([]);
  const mine = useCustomEmoji((s) => s.list);
  const favourites = useEmojiPacks((s) => s.favourites);
  useEffect(() => {
    if (custom) void useEmojiPacks.getState().load();
  }, [custom]);

  useEffect(() => {
    AsyncStorage.getItem(RECENT_KEY)
      .then((raw) => setRecent(raw ? JSON.parse(raw) : []))
      .catch(() => {});
  }, []);

  // Cells fill the width: 8 per row on a phone, more on wider screens.
  const perRow = Math.max(8, Math.floor((width - 24) / 48));
  const cell = Math.floor((width - 24) / perRow);
  // Your Flackle emoji packs and favorites (in messages and reactions).
  const packs: [string, string][] = [];
  const favs = custom ? favourites.filter((f) => CUSTOM_EMOJI.test(f) || !/^\d+$/.test(f)) : [];
  if (custom) {
    const byPack = new Map<string, string[]>();
    for (const e of mine) byPack.set(e.pack, [...(byPack.get(e.pack) ?? []), emojiToken(e)]);
    for (const [name, list] of byPack) packs.push([name, list.join(" ")]);
  }
  const recents = custom ? recent : recent.filter((e) => !CUSTOM_EMOJI.test(e));
  const sections = [
    ...(favs.length ? [["Favorites", favs.join(" ")] as [string, string]] : []),
    ...(recents.length ? [["Recent", recents.join(" ")] as [string, string]] : []),
    ...packs,
    ...CATEGORIES,
  ];

  return (
    <ScrollView contentContainerStyle={{ paddingHorizontal: 12, paddingBottom: t.s(16) }} keyboardShouldPersistTaps="handled">
      {sections.map(([title, list]) => (
        <View key={title}>
          <Text style={{ color: t.c.textFaint, fontSize: t.f(12), fontWeight: "700", textTransform: "uppercase", letterSpacing: 0.5, marginTop: t.s(10), marginBottom: t.s(4), marginLeft: 4 }}>
            {title}
          </Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
            {list.split(" ").filter(Boolean).map((e, i) => (
              <Pressable
                key={title + e + i}
                onPress={() => {
                  rememberEmoji(e);
                  onPick(e);
                }}
                style={({ pressed }) => ({ width: cell, height: cell, alignItems: "center", justifyContent: "center", borderRadius: 10, backgroundColor: pressed ? t.c.surfaceAlt : "transparent" })}
                accessibilityLabel={e.match(CUSTOM_EMOJI)?.[1] ?? e}
              >
                {CUSTOM_EMOJI.test(e) ? (
                  <Image source={{ uri: emojiUrl(e.match(CUSTOM_EMOJI)![2]) }} style={{ width: Math.min(32, cell * 0.66), height: Math.min(32, cell * 0.66) }} contentFit="contain" />
                ) : (
                  <Text style={{ fontSize: Math.min(30, cell * 0.62) }} allowFontScaling={false}>
                    {e}
                  </Text>
                )}
              </Pressable>
            ))}
          </View>
        </View>
      ))}
    </ScrollView>
  );
}

/** Bottom sheet for picking a reaction. */
export function EmojiPicker({ visible, onClose, onPick, custom = false }: { visible: boolean; onClose: () => void; onPick: (e: string) => void; custom?: boolean }) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const width = Math.min(t.width, 560);
  return (
    <Modal visible={visible} transparent animationType={pluginOn("reduceMotion") ? "none" : "slide"} onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <Pressable style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.4)" }} onPress={onClose} accessibilityLabel="Close emoji picker" />
      <View
        style={{
          height: Math.min(t.height * 0.6, 520), backgroundColor: t.c.surface, borderTopLeftRadius: t.s(18), borderTopRightRadius: t.s(18),
          paddingBottom: insets.bottom, width: "100%", maxWidth: 560, alignSelf: "center",
        }}
      >
        <View style={{ alignSelf: "center", width: t.s(38), height: 4, borderRadius: 2, backgroundColor: t.c.border, marginVertical: t.s(8) }} />
        {visible ? (
          <EmojiGrid
            width={width}
            custom={custom}
            onPick={(e) => {
              onClose();
              onPick(e);
            }}
          />
        ) : null}
      </View>
    </Modal>
  );
}
