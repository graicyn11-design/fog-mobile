import { Stack, router, useLocalSearchParams } from "expo-router";
import { Pressable, Text, View } from "react-native";

import { ChatView } from "../../../components/ChatView";
import { Icon } from "../../../components/ui";
import { openPins, openSearch } from "../../../lib/nav";
import { useChat } from "../../../lib/store";
import { useTheme } from "../../../lib/theme/useTheme";

export default function ChannelScreen() {
  const t = useTheme();
  const { serverId, channelId } = useLocalSearchParams<{ serverId: string; channelId: string }>();
  const channel = useChat((s) => s.channels[serverId]?.find((c) => c.id === channelId));
  const server = useChat((s) => s.servers.find((x) => x.id === serverId));
  const name = channel?.name ?? "channel";

  return (
    <>
      <Stack.Screen
        options={{
          headerTitle: () => (
            <View style={{ maxWidth: t.width - t.s(200) }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: t.s(4) }}>
                <Icon name="chatbox-outline" size={16} color={t.c.textMuted} />
                <Text style={{ color: t.c.text, fontSize: t.f(17), fontWeight: "700" }} numberOfLines={1}>
                  {name}
                </Text>
              </View>
              {server ? (
                <Text style={{ color: t.c.textFaint, fontSize: t.f(12) }} numberOfLines={1}>
                  {server.name}
                </Text>
              ) : null}
            </View>
          ),
          headerRight: () => (
            <View style={{ flexDirection: "row", alignItems: "center", gap: t.s(14) }}>
              <Pressable onPress={() => openSearch(`c:${serverId}:${channelId}`, `#${name}`)} hitSlop={8} accessibilityRole="button" accessibilityLabel="Search this channel">
                <Icon name="search" size={21} color={t.c.textMuted} />
              </Pressable>
              <Pressable onPress={() => openPins(`c:${serverId}:${channelId}`, `#${name}`)} hitSlop={8} accessibilityRole="button" accessibilityLabel="Pinned messages">
                <Icon name="pin-outline" size={21} color={t.c.textMuted} />
              </Pressable>
              <Pressable
                onPress={() => router.push({ pathname: "/members/[serverId]/[channelId]", params: { serverId, channelId } })}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel="Members"
                style={{ paddingRight: t.s(4) }}
              >
                <Icon name="people" size={22} color={t.c.textMuted} />
              </Pressable>
            </View>
          ),
        }}
      />
      <ChatView scope={{ kind: "channel", serverId, channelId }} title={name} startLabel={channel?.topic ?? `This is the start of #${name}.`} />
    </>
  );
}
