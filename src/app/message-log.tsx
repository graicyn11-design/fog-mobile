import { useMemo, useState } from "react";
import { Alert, FlatList, Platform, Text, TextInput, View } from "react-native";

import { Button, EmptyState, Icon } from "../components/ui";
import { useSettings } from "../lib/settings";
import { useChat } from "../lib/store";
import { useTheme } from "../lib/theme/useTheme";
import { dayLabel, timeOf } from "../lib/util/format";

export default function MessageLog() {
  const t = useTheme();
  const log = useChat((s) => s.log);
  const clear = useChat((s) => s.clearLog);
  const clock24 = useSettings((s) => s.clock24);
  const [q, setQ] = useState("");

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const stamp = (e: (typeof log)[number]) => e.deletedAt ?? e.edits[e.edits.length - 1]?.at ?? 0;
    return [...log]
      .sort((a, b) => stamp(b) - stamp(a))
      .filter((e) => !needle || `${e.author} ${e.content} ${e.edits.map((x) => x.content).join(" ")}`.toLowerCase().includes(needle));
  }, [log, q]);

  const confirmClear = () => {
    if (Platform.OS === "web") return clear();
    Alert.alert("Clear the message log?", "Everything it saved is removed from this phone.", [
      { text: "Cancel", style: "cancel" },
      { text: "Clear", style: "destructive", onPress: clear },
    ]);
  };

  if (!log.length) return <EmptyState icon="archive-outline" title="Nothing logged yet" body="Deleted and edited messages you see while Fog is open are saved here." />;

  return (
    <FlatList
      style={{ flex: 1, backgroundColor: t.c.bg }}
      contentContainerStyle={{ padding: t.s(14), gap: t.s(10), maxWidth: 760, width: "100%", alignSelf: "center" }}
      data={rows}
      keyExtractor={(e) => e.id}
      keyboardShouldPersistTaps="handled"
      ListHeaderComponent={
        <View style={{ flexDirection: "row", alignItems: "center", gap: t.s(8), backgroundColor: t.c.surface, borderRadius: t.s(12), paddingHorizontal: t.s(12), minHeight: t.s(42) }}>
          <Icon name="search" size={17} color={t.c.textFaint} />
          <TextInput value={q} onChangeText={setQ} placeholder="Search the log" placeholderTextColor={t.c.textFaint} style={{ flex: 1, color: t.c.text, fontSize: t.f(15), paddingVertical: t.s(8) }} />
        </View>
      }
      renderItem={({ item: e }) => {
        const at = e.deletedAt ?? e.edits[e.edits.length - 1]?.at ?? 0;
        return (
          <View style={{ backgroundColor: t.c.surface, borderRadius: t.s(12), padding: t.s(12), borderLeftWidth: 3, borderLeftColor: e.deletedAt ? t.c.danger : t.c.accent }}>
            <Text style={{ color: t.c.textFaint, fontSize: t.f(12) }}>
              {e.deletedAt ? "Deleted" : "Edited"} · {e.author || "unknown"} · {dayLabel(at)} {timeOf(at, clock24)}
            </Text>
            <Text style={{ color: t.c.text, fontSize: t.f(15), marginTop: t.s(4) }} selectable>
              {e.content || "(no text)"}
            </Text>
            {e.edits.map((x, i) => (
              <Text key={i} style={{ color: t.c.textFaint, fontSize: t.f(13), textDecorationLine: "line-through", marginTop: t.s(2) }} selectable>
                {x.content}
              </Text>
            ))}
          </View>
        );
      }}
      ListFooterComponent={<Button title="Clear message log" kind="danger" icon="trash-outline" onPress={confirmClear} style={{ marginTop: t.s(10) }} />}
    />
  );
}
