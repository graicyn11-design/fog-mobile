// A server's bans, for people who can ban: who's banned, why, and Unban.

import { Stack, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, Alert, FlatList, Platform, Pressable, Text, View } from "react-native";

import { Avatar, EmptyState } from "../../components/ui";
import { loadBans, unbanMember } from "../../lib/extras";
import type { User } from "../../lib/flackle/types";
import { useChat } from "../../lib/store";
import { useTheme } from "../../lib/theme/useTheme";
import { toast } from "../../lib/toast";

export default function BansScreen() {
  const t = useTheme();
  const { serverId } = useLocalSearchParams<{ serverId: string }>();
  const server = useChat((s) => s.servers.find((x) => x.id === serverId));
  const [bans, setBans] = useState<{ user: User; reason?: string }[] | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    loadBans(serverId).then(setBans).catch(() => setError(true));
  }, [serverId]);

  const unban = (u: User) => {
    const go = () =>
      unbanMember(serverId, u.id)
        .then(() => {
          setBans((cur) => cur?.filter((b) => b.user.id !== u.id) ?? null);
          toast(`Unbanned ${u.displayName}`);
        })
        .catch(() => toast("Couldn't unban them."));
    if (Platform.OS === "web") return void go();
    Alert.alert(`Unban ${u.displayName}?`, "They'll be able to join again with an invite.", [
      { text: "Cancel", style: "cancel" },
      { text: "Unban", onPress: () => void go() },
    ]);
  };

  return (
    <View style={{ flex: 1, backgroundColor: t.c.bg }}>
      <Stack.Screen options={{ title: server ? `Bans · ${server.name}` : "Bans" }} />
      {error ? (
        <EmptyState icon="lock-closed-outline" title="Couldn't load bans" body="You need the Ban Members permission to see them." />
      ) : !bans ? (
        <ActivityIndicator style={{ marginTop: t.s(40) }} color={t.c.accent} />
      ) : !bans.length ? (
        <EmptyState icon="hammer-outline" title="No one is banned" />
      ) : (
        <FlatList
          data={bans}
          keyExtractor={(b) => b.user.id}
          renderItem={({ item }) => (
            <View style={{ flexDirection: "row", alignItems: "center", gap: t.s(12), paddingHorizontal: t.s(16), paddingVertical: t.s(10) }}>
              <Avatar name={item.user.displayName} url={item.user.avatarUrl} size={40} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={{ color: t.c.text, fontSize: t.f(15), fontWeight: "700" }} numberOfLines={1}>{item.user.displayName}</Text>
                <Text style={{ color: t.c.textMuted, fontSize: t.f(12.5) }} numberOfLines={2}>{item.reason ? `Reason: ${item.reason}` : `@${item.user.username}`}</Text>
              </View>
              <Pressable onPress={() => unban(item.user)} accessibilityRole="button" style={{ paddingHorizontal: t.s(12), height: t.s(34), borderRadius: t.s(10), backgroundColor: t.c.surfaceAlt, justifyContent: "center" }}>
                <Text style={{ color: t.c.text, fontWeight: "700", fontSize: t.f(13.5) }}>Unban</Text>
              </Pressable>
            </View>
          )}
        />
      )}
    </View>
  );
}
