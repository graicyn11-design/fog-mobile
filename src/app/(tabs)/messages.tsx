import { useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ChatView } from "../../components/ChatView";
import { ConversationList } from "../../components/Lists";
import { Badge, EmptyState, Icon } from "../../components/ui";
import { useFriends } from "../../lib/social";
import { VoiceBar } from "../../components/Voice";
import type { Conversation } from "../../lib/flackle/types";
import { useTheme } from "../../lib/theme/useTheme";

export default function MessagesTab() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const [open, setOpen] = useState<Conversation | null>(null);
  const requests = useFriends((s) => s.incoming.length);

  const onOpen = (c: Conversation) => {
    if (t.wide) setOpen(c);
    else router.push({ pathname: "/dm/[id]", params: { id: c.id } });
  };

  return (
    <View style={{ flex: 1, backgroundColor: t.c.surface, paddingTop: insets.top }}>
    <VoiceBar />
    <View style={{ flex: 1, flexDirection: "row", paddingLeft: insets.left, paddingRight: t.wide ? 0 : insets.right }}>
      <View style={{ width: t.wide ? Math.min(360, t.width * 0.34) : undefined, flex: t.wide ? undefined : 1 }}>
        <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: t.s(16), paddingTop: t.s(10) }}>
          <Text style={{ flex: 1, color: t.c.text, fontSize: t.f(26), fontWeight: "800" }}>Messages</Text>
          {/* Friends, with a badge for incoming requests. */}
          <Pressable
            onPress={() => router.push("/friends")}
            accessibilityRole="button"
            accessibilityLabel={`Friends${requests ? `, ${requests} pending ${requests === 1 ? "request" : "requests"}` : ""}`}
            style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: t.s(6), paddingHorizontal: t.s(12), height: t.s(36), borderRadius: t.s(18), backgroundColor: t.c.surfaceAlt, opacity: pressed ? 0.8 : 1 })}
          >
            <Icon name="people" size={18} color={t.c.text} />
            <Text style={{ color: t.c.text, fontSize: t.f(14), fontWeight: "700" }}>Friends</Text>
            {requests ? <Badge count={requests} /> : null}
          </Pressable>
        </View>
        <ConversationList onOpen={onOpen} activeId={open?.id} />
      </View>
      {t.wide ? (
        <View style={{ flex: 1, borderLeftWidth: 1, borderLeftColor: t.c.border, backgroundColor: t.c.bg, paddingRight: insets.right }}>
          {open ? (
            <ChatView scope={{ kind: "dm", conversationId: open.id }} title={open.name} startLabel={`This is the beginning of your conversation with ${open.name}.`} atScreenBottom={false} />
          ) : (
            <EmptyState icon="chatbubbles-outline" title="Pick a conversation" />
          )}
        </View>
      ) : null}
    </View>
    </View>
  );
}
