import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";

import { ChatView } from "../../components/ChatView";
import { Avatar, Icon } from "../../components/ui";
import { openPins, openSearch } from "../../lib/nav";
import { useSettings } from "../../lib/settings";
import { useFriends } from "../../lib/social";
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
  // Group chats with someone you've blocked get a warning, like on Flackle.
  const blocked = useFriends((s) => s.blocked);
  const warnOn = useSettings((s) => s.groupDmBlockedWarnings);
  const [dismissed, setDismissed] = useState(false);
  const blockedHere = conv && conv.members.length > 2 && warnOn && !dismissed ? conv.members.filter((m) => blocked.some((b) => b.id === m.id)) : [];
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
              {conv && conv.members.length > 2 ? (
                <Pressable onPress={() => router.push({ pathname: "/group/[id]", params: { id } })} hitSlop={8} accessibilityLabel="Group settings">
                  <Icon name="people-outline" size={21} color={t.c.textMuted} />
                </Pressable>
              ) : null}
              <Pressable onPress={startCall} hitSlop={10} accessibilityLabel={inThisCall ? "Open call" : `Call ${name}`} style={{ paddingRight: t.s(4) }}>
                <Icon name={inThisCall ? "call" : "call-outline"} size={22} color={inThisCall ? t.c.success : t.c.text} />
              </Pressable>
            </View>
          ),
        }}
      />
      {blockedHere.length ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: t.s(10), paddingHorizontal: t.s(14), paddingVertical: t.s(10), backgroundColor: t.c.warning + "22", borderBottomWidth: 1, borderBottomColor: t.c.border }}>
          <Icon name="warning-outline" size={18} color={t.c.warning} />
          <Text style={{ flex: 1, color: t.c.text, fontSize: t.f(13.5) }}>
            Someone you've blocked is here: {blockedHere.map((m) => m.displayName).join(", ")}
          </Text>
          <Pressable onPress={() => setDismissed(true)} hitSlop={8} accessibilityLabel="Dismiss">
            <Icon name="close" size={18} color={t.c.textMuted} />
          </Pressable>
        </View>
      ) : null}
      <ChatView scope={{ kind: "dm", conversationId: id }} title={name} startLabel={`This is the beginning of your conversation with ${name}.`} />
    </>
  );
}
