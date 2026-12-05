// A server's emoji packs, like Flackle's server settings: make packs, rename or delete them, and
// add or remove emoji (pictures from your phone).

import { Image } from "expo-image";
import { Stack, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, Alert, Platform, Pressable, Text, View } from "react-native";

import { FormScreen, Pill, Section } from "../../components/Form";
import { Prompt } from "../../components/Prompt";
import { Button } from "../../components/ui";
import { deleteEmoji, uploadEmoji } from "../../lib/account";
import { createPack, deletePack, errorText, loadServerPacks, renamePack, type ServerPack } from "../../lib/admin";
import { useTheme } from "../../lib/theme/useTheme";
import { toast } from "../../lib/toast";
import { pickImage } from "../../lib/util/pickImage";

export default function ServerEmoji() {
  const t = useTheme();
  const { serverId } = useLocalSearchParams<{ serverId: string }>();
  const [data, setData] = useState<{ packs: ServerPack[]; limit?: number } | null>(null);
  const [naming, setNaming] = useState<ServerPack | "new" | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const reload = () => loadServerPacks(serverId).then(setData).catch(() => setData({ packs: [] }));
  useEffect(() => {
    void reload();
  }, [serverId]);

  const add = async (p: ServerPack) => {
    const f = await pickImage([1, 1]);
    if (!f) return;
    const name = f.name.replace(/\.[^.]+$/, "").replace(/[^\w~-]/g, "_").slice(0, 32) || "emoji";
    setBusy(p.id);
    try {
      await uploadEmoji(p.id, f, name);
      toast(`Added :${name}:`);
      await reload();
    } catch (e) {
      toast(errorText(e, "Couldn't add it. Emoji must be small pictures (under 256 KB)."));
    } finally {
      setBusy(null);
    }
  };

  const confirm = (title: string, go: () => void) => {
    if (Platform.OS === "web") return go();
    Alert.alert(title, undefined, [{ text: "Cancel", style: "cancel" }, { text: "Delete", style: "destructive", onPress: go }]);
  };

  return (
    <FormScreen>
      <Stack.Screen options={{ title: "Emoji" }} />
      {!data ? (
        <ActivityIndicator style={{ marginTop: t.s(40) }} color={t.c.accent} />
      ) : (
        <>
          <View style={{ padding: t.s(14) }}>
            <Button title="New pack" icon="add" onPress={() => setNaming("new")} disabled={data.limit != null && data.packs.length >= data.limit} />
            {data.limit != null ? <Text style={{ color: t.c.textFaint, fontSize: t.f(12.5), marginTop: t.s(6) }}>{data.packs.length} of {data.limit} packs. Lifts give the server more.</Text> : null}
          </View>
          {data.packs.map((p) => (
            <Section key={p.id} title={p.name}>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: t.s(10), padding: t.s(14) }}>
                {p.emojis.length ? (
                  p.emojis.map((e) => (
                    <Pressable key={e.id} onLongPress={() => confirm(`Remove :${e.name}:?`, () => void deleteEmoji(p.id, e.id).then(reload).catch(() => toast("Couldn't remove it.")))} accessibilityLabel={`${e.name}, hold to remove`} style={{ alignItems: "center", width: t.s(56) }}>
                      <Image source={{ uri: e.url }} style={{ width: t.s(32), height: t.s(32) }} contentFit="contain" />
                      <Text style={{ color: t.c.textFaint, fontSize: t.f(10) }} numberOfLines={1}>{e.name}</Text>
                    </Pressable>
                  ))
                ) : (
                  <Text style={{ color: t.c.textFaint }}>No emoji yet.</Text>
                )}
              </View>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: t.s(8), paddingHorizontal: t.s(14), paddingBottom: t.s(14) }}>
                {busy === p.id ? <ActivityIndicator color={t.c.accent} /> : <Pill label="Add emoji" icon="add" kind="primary" onPress={() => void add(p)} />}
                <Pill label="Rename" onPress={() => setNaming(p)} />
                <Pill label="Delete pack" kind="danger" onPress={() => confirm(`Delete ${p.name}?`, () => void deletePack(p.id).then(reload).catch((e) => toast(errorText(e, "Couldn't delete it."))))} />
              </View>
              {p.emojis.length ? <Text style={{ color: t.c.textFaint, fontSize: t.f(12), paddingHorizontal: t.s(14), paddingBottom: t.s(12) }}>Hold an emoji to remove it.</Text> : null}
            </Section>
          ))}
        </>
      )}
      <Prompt
        visible={!!naming}
        title={naming === "new" ? "New emoji pack" : "Rename pack"}
        initial={naming && naming !== "new" ? naming.name : ""}
        placeholder="Pack name"
        submitLabel={naming === "new" ? "Create" : "Rename"}
        onClose={() => setNaming(null)}
        onSubmit={(name) => {
          const n = naming;
          (n === "new" ? createPack(serverId, name) : n ? renamePack(n.id, name) : Promise.resolve())
            .then(reload)
            .catch((e) => toast(errorText(e, n === "new" ? "Couldn't make the pack." : "Couldn't rename it.")));
        }}
      />
    </FormScreen>
  );
}
