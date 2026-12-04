// Saved media: pictures, videos and files you saved on Flackle. Tap to view; long-press to unsave.

import { Image } from "expo-image";
import { Stack } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, Alert, FlatList, Linking, Platform, Pressable, Text, View } from "react-native";

import { useImageViewer } from "../components/ImageViewer";
import { EmptyState, Icon } from "../components/ui";
import { loadSaved, unsaveMedia, type SavedItem } from "../lib/extras";
import { useTheme } from "../lib/theme/useTheme";
import { toast } from "../lib/toast";

const mb = (n?: number) => (n ? `${(n / 1048576).toFixed(n > 10485760 ? 0 : 1)} MB` : "");

export default function SavedScreen() {
  const t = useTheme();
  const open = useImageViewer((s) => s.open);
  const [items, setItems] = useState<SavedItem[] | null>(null);
  const [cursor, setCursor] = useState<string | undefined>();
  const [usage, setUsage] = useState<{ used?: number; budget?: number }>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  const load = async (more = false) => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await loadSaved(more ? cursor : undefined);
      setItems((cur) => (more && cur ? [...cur, ...res.items] : res.items));
      setCursor(res.cursor);
      setUsage({ used: res.used, budget: res.budget });
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => {
    void load();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const cols = Math.max(3, Math.floor(t.width / 130));
  const size = Math.floor((t.width - t.s(4) * (cols + 1)) / cols);

  const unsave = (it: SavedItem) => {
    const go = () => unsaveMedia(it).then(() => setItems((cur) => cur?.filter((x) => x.id !== it.id) ?? null)).catch(() => toast("Couldn't unsave it."));
    if (Platform.OS === "web") return void go();
    Alert.alert("Remove from saved?", it.name, [{ text: "Cancel", style: "cancel" }, { text: "Remove", style: "destructive", onPress: () => void go() }]);
  };

  return (
    <View style={{ flex: 1, backgroundColor: t.c.bg }}>
      <Stack.Screen options={{ title: "Saved media" }} />
      {error ? (
        <EmptyState icon="bookmark-outline" title="Couldn't load saved media" />
      ) : !items ? (
        <ActivityIndicator style={{ marginTop: t.s(40) }} color={t.c.accent} />
      ) : !items.length ? (
        <EmptyState icon="bookmark-outline" title="Nothing saved yet" body="Files you save on Flackle show up here." />
      ) : (
        <FlatList
          data={items}
          key={cols}
          numColumns={cols}
          keyExtractor={(x) => x.id}
          contentContainerStyle={{ padding: t.s(4), gap: t.s(4) }}
          columnWrapperStyle={{ gap: t.s(4) }}
          onEndReached={() => cursor && load(true)}
          onEndReachedThreshold={0.5}
          ListHeaderComponent={usage.used && usage.budget ? <Text style={{ color: t.c.textFaint, fontSize: t.f(12), margin: t.s(8) }}>{mb(usage.used)} of {mb(usage.budget)} used</Text> : undefined}
          renderItem={({ item }) => {
            const image = (item.contentType ?? "").startsWith("image") || /\.(png|jpe?g|gif|webp)(\?|$)/i.test(item.url);
            return (
              <Pressable
                onPress={() => (image ? open(item.url) : Linking.openURL(item.url).catch(() => {}))}
                onLongPress={() => unsave(item)}
                style={{ width: size, height: size, borderRadius: t.s(8), overflow: "hidden", backgroundColor: t.c.surface, alignItems: "center", justifyContent: "center" }}
                accessibilityLabel={item.name ?? "Saved file"}
              >
                {image ? (
                  <Image source={{ uri: item.url }} style={{ width: "100%", height: "100%" }} contentFit="cover" />
                ) : (
                  <View style={{ alignItems: "center", gap: t.s(4), padding: t.s(6) }}>
                    <Icon name={(item.contentType ?? "").startsWith("video") ? "videocam-outline" : "document-outline"} size={26} color={t.c.textMuted} />
                    <Text style={{ color: t.c.textMuted, fontSize: t.f(11) }} numberOfLines={2}>{item.name ?? "File"}</Text>
                  </View>
                )}
              </Pressable>
            );
          }}
        />
      )}
    </View>
  );
}
