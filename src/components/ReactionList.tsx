// "View Reactions": who reacted with each emoji on a message.

import { Image } from "expo-image";
import { useEffect, useState } from "react";
import { ActivityIndicator, Modal, Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import type { Message, Scope, User } from "../lib/flackle/types";
import { pluginOn } from "../lib/fog";
import { loadReactionUsers } from "../lib/social";
import { useTheme } from "../lib/theme/useTheme";
import { useProfile } from "./ProfileSheet";
import { Avatar } from "./ui";

export function ReactionList({ m, scope, onClose }: { m: Message | null; scope: Scope; onClose: () => void }) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const [emoji, setEmoji] = useState<string | null>(null);
  const [users, setUsers] = useState<User[] | null>(null);
  const reactions = m?.reactions ?? [];
  useEffect(() => {
    setEmoji(reactions[0]?.emoji ?? null);
  }, [m]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!m || !emoji) return;
    setUsers(null);
    loadReactionUsers(scope, m.id, emoji).then(setUsers).catch(() => setUsers([]));
  }, [m, emoji]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <Modal visible={!!m} transparent animationType={pluginOn("reduceMotion") ? "none" : "slide"} onRequestClose={onClose} statusBarTranslucent>
      <Pressable style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.45)" }} onPress={onClose} accessibilityLabel="Close" />
      <View style={{ maxHeight: "70%", backgroundColor: t.c.surface, borderTopLeftRadius: t.s(18), borderTopRightRadius: t.s(18), paddingBottom: insets.bottom + t.s(8), width: "100%", maxWidth: 560, alignSelf: "center" }}>
        <Text style={{ color: t.c.text, fontSize: t.f(16), fontWeight: "800", padding: t.s(16), paddingBottom: t.s(8) }}>Reactions</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: t.s(8), paddingHorizontal: t.s(14), paddingBottom: t.s(10) }} style={{ flexGrow: 0 }}>
          {reactions.map((r) => (
            <Pressable
              key={r.emoji}
              onPress={() => setEmoji(r.emoji)}
              accessibilityRole="tab"
              accessibilityState={{ selected: emoji === r.emoji }}
              style={{ flexDirection: "row", alignItems: "center", gap: t.s(6), paddingHorizontal: t.s(12), height: t.s(34), borderRadius: t.s(17), backgroundColor: emoji === r.emoji ? t.c.accent + "40" : t.c.surfaceAlt, borderWidth: 1, borderColor: emoji === r.emoji ? t.c.accent : "transparent" }}
            >
              {r.imageUrl ? <Image source={{ uri: r.imageUrl }} style={{ width: t.s(18), height: t.s(18) }} contentFit="contain" /> : <Text style={{ fontSize: t.f(16) }}>{r.emoji}</Text>}
              <Text style={{ color: t.c.text, fontWeight: "700", fontSize: t.f(13) }}>{r.count}</Text>
            </Pressable>
          ))}
        </ScrollView>
        {!users ? (
          <ActivityIndicator style={{ margin: t.s(20) }} color={t.c.accent} />
        ) : (
          <ScrollView>
            {users.map((u) => (
              <Pressable
                key={u.id}
                onPress={() => {
                  onClose();
                  useProfile.getState().show({ userId: u.id, serverId: scope.kind === "channel" ? scope.serverId : undefined, user: u });
                }}
                style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: t.s(12), paddingHorizontal: t.s(16), paddingVertical: t.s(8), backgroundColor: pressed ? t.c.surfaceAlt : "transparent" })}
              >
                <Avatar name={u.displayName} url={u.avatarUrl} size={34} />
                <View>
                  <Text style={{ color: t.c.text, fontSize: t.f(15), fontWeight: "600" }}>{u.displayName}</Text>
                  <Text style={{ color: t.c.textFaint, fontSize: t.f(12.5) }}>@{u.username}</Text>
                </View>
              </Pressable>
            ))}
            {!users.length ? <Text style={{ color: t.c.textFaint, padding: t.s(16) }}>Couldn't load who reacted.</Text> : null}
          </ScrollView>
        )}
      </View>
    </Modal>
  );
}
