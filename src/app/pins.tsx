// Pinned messages of a channel or DM. Tap one to jump to it.

import { Stack, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, FlatList, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ResultRow } from "../components/MessageResults";
import { EmptyState } from "../components/ui";
import { parseScope, type Message } from "../lib/flackle/types";
import { openScope } from "../lib/nav";
import { loadPins } from "../lib/social";
import { useTheme } from "../lib/theme/useTheme";

export default function PinsScreen() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { scope, title } = useLocalSearchParams<{ scope: string; title?: string }>();
  const [pins, setPins] = useState<Message[] | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    const s = parseScope(scope);
    if (!s) return;
    loadPins(s)
      .then(setPins)
      .catch(() => setError(true));
  }, [scope]);

  return (
    <View style={{ flex: 1, backgroundColor: t.c.bg }}>
      <Stack.Screen options={{ title: title ? `Pinned in ${title}` : "Pinned messages" }} />
      {error ? (
        <EmptyState icon="alert-circle-outline" title="Couldn't load pins" body="Check your connection and try again." />
      ) : !pins ? (
        <ActivityIndicator style={{ marginTop: t.s(40) }} color={t.c.accent} />
      ) : !pins.length ? (
        <EmptyState icon="pin-outline" title="No pinned messages" body="Long-press a message and choose Pin message." />
      ) : (
        <FlatList
          data={pins}
          keyExtractor={(m) => m.id}
          contentContainerStyle={{ paddingVertical: t.s(8), paddingBottom: insets.bottom + t.s(16) }}
          renderItem={({ item }) => <ResultRow m={item} t={t} onPress={() => openScope(scope, item.id)} />}
        />
      )}
    </View>
  );
}
