// Opened by flackle.com/invite/CODE links (from chats, or from other apps on Android).

import { Stack, useLocalSearchParams } from "expo-router";
import { View } from "react-native";

import { InviteCard } from "../../components/InviteCard";
import { useTheme } from "../../lib/theme/useTheme";

export default function InviteScreen() {
  const t = useTheme();
  const { code } = useLocalSearchParams<{ code: string }>();
  const c = String(code ?? "").toUpperCase();
  return (
    <View style={{ flex: 1, backgroundColor: t.c.bg, padding: t.s(16), alignItems: "center" }}>
      <Stack.Screen options={{ title: "Invite" }} />
      <InviteCard code={c} t={t} width={Math.min(t.width - t.s(32), 480)} />
    </View>
  );
}
