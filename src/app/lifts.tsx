// Lifts (Flackle's server boosts): yours, which server each one lifts, and moving one to a server.

import { Stack, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, FlatList, Pressable, Text, View } from "react-native";

import { Avatar, EmptyState, Icon } from "../components/ui";
import { assignLift, loadLifts, removeLift, type Lift } from "../lib/extras";
import { useChat } from "../lib/store";
import { useTheme } from "../lib/theme/useTheme";
import { toast } from "../lib/toast";

export default function LiftsScreen() {
  const t = useTheme();
  const { server } = useLocalSearchParams<{ server?: string }>();
  const servers = useChat((s) => s.servers);
  const target = servers.find((x) => x.id === server);
  const [lifts, setLifts] = useState<Lift[] | null>(null);
  const [error, setError] = useState(false);

  const reload = () => loadLifts().then(setLifts).catch(() => setError(true));
  useEffect(() => {
    void reload();
  }, []);

  return (
    <View style={{ flex: 1, backgroundColor: t.c.bg }}>
      <Stack.Screen options={{ title: target ? `Lift ${target.name}` : "Your lifts" }} />
      {error ? (
        <EmptyState icon="rocket-outline" title="Couldn't load your lifts" />
      ) : !lifts ? (
        <ActivityIndicator style={{ marginTop: t.s(40) }} color={t.c.accent} />
      ) : !lifts.length ? (
        <EmptyState icon="rocket-outline" title="No lifts yet" body="Lifts come with a Flackle membership. Get one on flackle.com, then lift your favorite servers here." />
      ) : (
        <FlatList
          data={lifts}
          keyExtractor={(l) => l.id}
          contentContainerStyle={{ padding: t.s(12), gap: t.s(10) }}
          ListHeaderComponent={target ? <Text style={{ color: t.c.textMuted, fontSize: t.f(13.5), marginBottom: t.s(6) }}>Pick a lift to put on {target.name}.</Text> : undefined}
          renderItem={({ item, index }) => {
            const on = servers.find((x) => x.id === item.serverId);
            return (
              <View style={{ flexDirection: "row", alignItems: "center", gap: t.s(12), padding: t.s(12), borderRadius: t.s(14), backgroundColor: t.c.surface }}>
                <View style={{ width: t.s(40), height: t.s(40), borderRadius: t.s(12), backgroundColor: t.c.accent + "33", alignItems: "center", justifyContent: "center" }}>
                  <Icon name="rocket" size={20} color={t.c.accent} />
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={{ color: t.c.text, fontSize: t.f(15), fontWeight: "700" }}>Lift {index + 1}</Text>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: t.s(6) }}>
                    {on ? <Avatar name={on.name} url={on.iconUrl} size={16} square /> : null}
                    <Text style={{ color: t.c.textMuted, fontSize: t.f(12.5) }} numberOfLines={1}>{on ? `On ${on.name}` : item.serverName ? `On ${item.serverName}` : "Not used"}</Text>
                  </View>
                </View>
                {target && item.serverId !== target.id ? (
                  <Pressable
                    onPress={() => assignLift(item.id, target.id).then(() => { toast(`Lifted ${target.name}`); void reload(); }).catch(() => toast("Couldn't move the lift."))}
                    style={{ paddingHorizontal: t.s(12), height: t.s(34), borderRadius: t.s(10), backgroundColor: t.c.accent, justifyContent: "center" }}
                    accessibilityRole="button"
                  >
                    <Text style={{ color: "#fff", fontWeight: "700", fontSize: t.f(13.5) }}>{item.serverId ? "Move here" : "Use here"}</Text>
                  </Pressable>
                ) : item.serverId ? (
                  <Pressable
                    onPress={() => removeLift(item.id).then(() => { toast("Lift removed"); void reload(); }).catch(() => toast("Couldn't remove the lift."))}
                    style={{ paddingHorizontal: t.s(12), height: t.s(34), borderRadius: t.s(10), backgroundColor: t.c.surfaceAlt, justifyContent: "center" }}
                    accessibilityRole="button"
                  >
                    <Text style={{ color: t.c.text, fontWeight: "700", fontSize: t.f(13.5) }}>Remove</Text>
                  </Pressable>
                ) : null}
              </View>
            );
          }}
        />
      )}
    </View>
  );
}
