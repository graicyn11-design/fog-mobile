// Your Flackle gifts: what you have, claim, and turn them on or off. Also opens a gift link.

import { Stack, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, FlatList, Pressable, Text, View } from "react-native";

import { EmptyState, Icon } from "../components/ui";
import { giftAction, loadGift, loadGifts, type Gift } from "../lib/extras";
import { useTheme } from "../lib/theme/useTheme";
import { toast } from "../lib/toast";

export default function GiftsScreen() {
  const t = useTheme();
  const { code } = useLocalSearchParams<{ code?: string }>();
  const [gifts, setGifts] = useState<Gift[] | null>(null);
  const [error, setError] = useState(false);

  const reload = () => (code ? loadGift(code).then((g) => [g]) : loadGifts()).then(setGifts).catch(() => setError(true));
  useEffect(() => {
    void reload();
  }, [code]); // eslint-disable-line react-hooks/exhaustive-deps

  const act = (g: Gift, a: "claim" | "reactivate" | "deactivate") =>
    giftAction(g.code, a)
      .then(() => {
        toast(a === "claim" ? "Gift claimed!" : a === "reactivate" ? "Gift turned on" : "Gift turned off");
        void reload();
      })
      .catch(() => toast(a === "claim" ? "Couldn't claim this gift." : "Couldn't change the gift."));

  return (
    <View style={{ flex: 1, backgroundColor: t.c.bg }}>
      <Stack.Screen options={{ title: code ? "Gift" : "Your gifts" }} />
      {error ? (
        <EmptyState icon="gift-outline" title={code ? "Couldn't load this gift" : "Couldn't load your gifts"} />
      ) : !gifts ? (
        <ActivityIndicator style={{ marginTop: t.s(40) }} color={t.c.accent} />
      ) : !gifts.length ? (
        <EmptyState icon="gift-outline" title="No gifts yet" body="Gifts people send you show up here." />
      ) : (
        <FlatList
          data={gifts}
          keyExtractor={(g) => g.code}
          contentContainerStyle={{ padding: t.s(12), gap: t.s(10) }}
          renderItem={({ item: g }) => (
            <View style={{ flexDirection: "row", alignItems: "center", gap: t.s(12), padding: t.s(14), borderRadius: t.s(14), backgroundColor: t.c.surface }}>
              <View style={{ width: t.s(44), height: t.s(44), borderRadius: t.s(12), backgroundColor: t.c.accent + "33", alignItems: "center", justifyContent: "center" }}>
                <Icon name="gift" size={22} color={t.c.accent} />
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={{ color: t.c.text, fontSize: t.f(15), fontWeight: "700" }} numberOfLines={1}>{g.title}</Text>
                <Text style={{ color: t.c.textMuted, fontSize: t.f(12.5) }} numberOfLines={1}>
                  {g.from ? `From ${g.from.displayName}` : ""}{g.claimed ? (g.from ? " · " : "") + (g.active === false ? "Off" : "Claimed") : ""}
                </Text>
              </View>
              <Pressable
                onPress={() => act(g, !g.claimed ? "claim" : g.active === false ? "reactivate" : "deactivate")}
                accessibilityRole="button"
                style={{ paddingHorizontal: t.s(12), height: t.s(34), borderRadius: t.s(10), backgroundColor: !g.claimed ? t.c.accent : t.c.surfaceAlt, justifyContent: "center" }}
              >
                <Text style={{ color: !g.claimed ? "#fff" : t.c.text, fontWeight: "700", fontSize: t.f(13.5) }}>{!g.claimed ? "Claim" : g.active === false ? "Turn on" : "Turn off"}</Text>
              </Pressable>
            </View>
          )}
        />
      )}
    </View>
  );
}
