// Search messages in a channel or DM, like Discord's search. Tap a result to jump to it.

import { Stack, useLocalSearchParams } from "expo-router";
import { useRef, useState } from "react";
import { ActivityIndicator, FlatList, Pressable, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ResultRow } from "../components/MessageResults";
import { EmptyState, Icon } from "../components/ui";
import { parseScope, type Message } from "../lib/flackle/types";
import { openScope } from "../lib/nav";
import { searchMessages } from "../lib/social";
import { useTheme } from "../lib/theme/useTheme";

export default function SearchScreen() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { scope, title } = useLocalSearchParams<{ scope: string; title?: string }>();
  const [q, setQ] = useState("");
  const [results, setResults] = useState<Message[] | null>(null);
  const [cursor, setCursor] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = useRef(0);

  const go = async (more = false) => {
    const s = parseScope(scope);
    const query = q.trim();
    if (!s || !query) return;
    const id = ++run.current;
    setBusy(true);
    setError(null);
    try {
      const res = await searchMessages(s, query, more ? cursor : undefined);
      if (id !== run.current) return;
      setResults((cur) => (more && cur ? [...cur, ...res.messages] : res.messages));
      setCursor(res.cursor);
    } catch (e) {
      if (id === run.current) setError(e instanceof Error ? e.message : "Search failed.");
    } finally {
      if (id === run.current) setBusy(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: t.c.bg }}>
      <Stack.Screen options={{ title: title ? `Search ${title}` : "Search" }} />
      <View style={{ flexDirection: "row", alignItems: "center", gap: t.s(8), margin: t.s(12), paddingHorizontal: t.s(12), height: t.s(44), borderRadius: t.s(12), backgroundColor: t.c.surface }}>
        <Icon name="search" size={18} color={t.c.textFaint} />
        <TextInput
          value={q}
          onChangeText={setQ}
          onSubmitEditing={() => go()}
          placeholder="Search messages"
          placeholderTextColor={t.c.textFaint}
          returnKeyType="search"
          autoFocus
          style={{ flex: 1, color: t.c.text, fontSize: t.f(15) }}
          accessibilityLabel="Search messages"
        />
        {q ? (
          <Pressable onPress={() => setQ("")} hitSlop={8} accessibilityLabel="Clear search">
            <Icon name="close-circle" size={18} color={t.c.textFaint} />
          </Pressable>
        ) : null}
      </View>
      {error ? (
        <EmptyState icon="alert-circle-outline" title="Couldn't search" body={error} />
      ) : busy && !results ? (
        <ActivityIndicator style={{ marginTop: t.s(30) }} color={t.c.accent} />
      ) : results && !results.length ? (
        <EmptyState icon="search-outline" title="No results" body={`Nothing matched "${q.trim()}".`} />
      ) : results ? (
        <FlatList
          data={results}
          keyExtractor={(m) => m.id}
          contentContainerStyle={{ paddingBottom: insets.bottom + t.s(16) }}
          ListHeaderComponent={<Text style={{ color: t.c.textFaint, fontSize: t.f(12), fontWeight: "800", marginHorizontal: t.s(16), marginBottom: t.s(4) }}>{results.length} {results.length === 1 ? "RESULT" : "RESULTS"}</Text>}
          renderItem={({ item }) => <ResultRow m={item} t={t} onPress={() => openScope(scope, item.id)} />}
          onEndReached={() => cursor && !busy && go(true)}
          onEndReachedThreshold={0.5}
          ListFooterComponent={busy ? <ActivityIndicator style={{ margin: t.s(16) }} color={t.c.accent} /> : undefined}
        />
      ) : (
        <EmptyState icon="search-outline" title={`Search ${title ?? "this chat"}`} body="Type words to find, then press search." />
      )}
    </View>
  );
}
