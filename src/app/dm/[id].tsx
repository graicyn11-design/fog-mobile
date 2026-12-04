import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { Pressable, Text, View } from "react-native";

import { ChatView } from "../../components/ChatView";
import { Avatar, Icon } from "../../components/ui";
import { openPins, openSearch } from "../../lib/nav";
import { useChat } from "../../lib/store";
import { useTheme } from "../../lib/theme/useTheme";
import { useVoice } from "../../lib/voice";

export default function DmScreen() {
  const t = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const conv = useChat((s) => s.conversations.find((c) => c.id === id));
  const name = conv?.name ?? "Direct message";
  const router = useRouter();
  const inThisCall = useVoice((s) => s.status !== "idle" && s.kind === "dm" && s.channelId === id);
  const callDm = useVoice((s) => s.callDm);
  const startCall = () => {
    if (!inThisCall) callDm({ id, name });
    router.push({ pathname: "/voice/[serverId]/[channelId]", params: { serverId: "dm", channelId: id } });
  };

  return (
    <>
      <Stack.Screen
        options={{
          headerTitle: () => (
            <View style={{ flexDirection: "row", alignItems: "center", gap: t.s(10), maxWidth: t.width - t.s(200) }}>
              <Avatar name={name} url={conv?.avatarUrl} size={30} />
              <View style={{ flexShrink: 1 }}>
                <Text style={{ color: t.c.text, fontSize: t.f(17), fontWeight: "700" }} numberOfLines={1}>
                  {name}
                </Text>
                {conv && conv.members.length > 2 ? (
                  <Text style={{ color: t.c.textFaint, fontSize: t.f(12) }}>{conv.members.length} members</Text>
                ) : null}
              </View>
            </View>
          ),
          headerRight: () => (
            <View style={{ flexDirection: "row", alignItems: "center", gap: t.s(14) }}>
              <Pressable onPress={() => openSearch(`d:${id}`, name)} hitSlop={8} accessibilityLabel="Search this conversation">
                <Icon name="search" size={21} color={t.c.textMuted} />
              </Pressable>
              <Pressable onPress={() => openPins(`d:${id}`, name)} hitSlop={8} accessibilityLabel="Pinned messages">
                <Icon name="pin-outline" size={21} color={t.c.textMuted} />
              </Pressable>
              <Pressable onPress={startCall} hitSlop={10} accessibilityLabel={inThisCall ? "Open call" : `Call ${name}`} style={{ paddingRight: t.s(4) }}>
                <Icon name={inThisCall ? "call" : "call-outline"} size={22} color={inThisCall ? t.c.success : t.c.text} />
              </Pressable>
            </View>
          ),
        }}
      />
      <ChatView scope={{ kind: "dm", conversationId: id }} title={name} startLabel={`This is the beginning of your conversation with ${name}.`} />
    </>
  );
}
