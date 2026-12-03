import { Stack, useLocalSearchParams } from "expo-router";
import { Text, View } from "react-native";

import { ChatView } from "../../components/ChatView";
import { Avatar } from "../../components/ui";
import { useChat } from "../../lib/store";
import { useTheme } from "../../lib/theme/useTheme";

export default function DmScreen() {
  const t = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const conv = useChat((s) => s.conversations.find((c) => c.id === id));
  const name = conv?.name ?? "Direct message";

  return (
    <>
      <Stack.Screen
        options={{
          headerTitle: () => (
            <View style={{ flexDirection: "row", alignItems: "center", gap: t.s(10), maxWidth: t.width - t.s(140) }}>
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
        }}
      />
      <ChatView scope={{ kind: "dm", conversationId: id }} title={name} startLabel={`This is the beginning of your conversation with ${name}.`} />
    </>
  );
}
