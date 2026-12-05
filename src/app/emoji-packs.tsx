// Emoji packs, like Flackle's emoji settings: the packs you can use (subscribe or not), your
// favorites, adding emoji to packs you manage, and whether new packs are added automatically.

import { Image } from "expo-image";
import { Stack } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, Alert, Platform, Pressable, Text, View } from "react-native";

import { Field, FormScreen, Pill, Section, SwitchRow } from "../components/Form";
import { Avatar } from "../components/ui";
import { deleteEmoji, uploadEmoji, useEmojiPacks, type EmojiPack } from "../lib/account";
import { createPack, errorText } from "../lib/admin";
import { Prompt } from "../components/Prompt";
import { Button } from "../components/ui";
import { emojiToken } from "../lib/customEmoji";
import { useTheme } from "../lib/theme/useTheme";
import { toast } from "../lib/toast";
import { pickImage } from "../lib/util/pickImage";

export default function EmojiPacks() {
  const t = useTheme();
  const e = useEmojiPacks();
  const [open, setOpen] = useState<string | null>(null);
  const [naming, setNaming] = useState(false);

  useEffect(() => {
    void useEmojiPacks.getState().load(true);
  }, []);

  const favs = e.packs.flatMap((p) => p.emojis).filter((x) => e.favourites.includes(emojiToken(x)) || e.favourites.includes(x.id));

  return (
    <FormScreen>
      <Stack.Screen options={{ title: "Emoji" }} />
      {!e.loaded ? <ActivityIndicator style={{ marginTop: t.s(40) }} color={t.c.accent} /> : null}
      <Section title="Favorites" note="Tap an emoji in a pack below to add or remove it here. Favorites show first in the emoji picker.">
        {favs.length ? (
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: t.s(8), padding: t.s(14) }}>
            {favs.map((x) => (
              <Pressable key={x.id} onPress={() => e.toggleFavourite(emojiToken(x))} accessibilityLabel={`Remove ${x.name} from favorites`}>
                <Image source={{ uri: x.url }} style={{ width: t.s(34), height: t.s(34) }} contentFit="contain" />
              </Pressable>
            ))}
          </View>
        ) : (
          <Text style={{ color: t.c.textFaint, padding: t.s(16) }}>No favorites yet.</Text>
        )}
      </Section>

      <View style={{ paddingHorizontal: t.s(14), paddingTop: t.s(14) }}>
        <Button title="Create a personal pack" icon="add" kind="secondary" onPress={() => setNaming(true)} />
        {e.personalLimit != null ? <Text style={{ color: t.c.textFaint, fontSize: t.f(12.5), marginTop: t.s(6) }}>You can have {e.personalLimit} personal pack{e.personalLimit === 1 ? "" : "s"}.</Text> : null}
      </View>
      <Prompt
        visible={naming}
        title="New emoji pack"
        placeholder="Pack name"
        submitLabel="Create"
        onClose={() => setNaming(false)}
        onSubmit={(name) => createPack(null, name).then(() => e.load(true)).then(() => toast("Pack created")).catch((err) => toast(errorText(err, "Couldn't make the pack.")))}
      />
      <Section title="Packs">
        <SwitchRow label="Add packs from servers I join" value={e.autoSubscribe} onChange={(v) => e.saveSettings({ autoSubscribe: v }).catch(() => toast("Couldn't save."))} />
        <SwitchRow label="Add new packs from my servers" value={e.autoSubscribeNew} onChange={(v) => e.saveSettings({ autoSubscribeNew: v }).catch(() => toast("Couldn't save."))} />
      </Section>

      {e.packs.map((p) => (
        <PackCard key={p.id} pack={p} open={open === p.id} onToggle={() => setOpen(open === p.id ? null : p.id)} />
      ))}
    </FormScreen>
  );
}

function PackCard({ pack, open, onToggle }: { pack: EmojiPack; open: boolean; onToggle: () => void }) {
  const t = useTheme();
  const e = useEmojiPacks();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);

  const add = async () => {
    const f = await pickImage([1, 1]);
    if (!f) return;
    const n = (name.trim() || f.name.replace(/\.[^.]+$/, "")).replace(/[^\w~-]/g, "_").slice(0, 32);
    setBusy(true);
    try {
      await uploadEmoji(pack.id, f, n);
      setName("");
      toast(`Added :${n}:`);
    } catch (err) {
      toast(errorText(err, "Couldn't add the emoji. It must be under 256 KB."));
    } finally {
      setBusy(false);
    }
  };

  const remove = (id: string, n: string) => {
    const go = () => deleteEmoji(pack.id, id).catch((err) => toast(errorText(err, "Couldn't remove it.")));
    if (Platform.OS === "web") return void go();
    Alert.alert(`Remove :${n}:?`, undefined, [{ text: "Cancel", style: "cancel" }, { text: "Remove", style: "destructive", onPress: go }]);
  };

  return (
    <Section>
      <Pressable onPress={onToggle} style={{ flexDirection: "row", alignItems: "center", gap: t.s(12), padding: t.s(14) }} accessibilityRole="button">
        <Avatar name={pack.sourceName ?? pack.name} url={pack.sourceIconUrl ?? pack.emojis[0]?.url} size={36} square />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={{ color: t.c.text, fontSize: t.f(15.5), fontWeight: "700" }} numberOfLines={1}>{pack.name}</Text>
          <Text style={{ color: t.c.textFaint, fontSize: t.f(12.5) }} numberOfLines={1}>
            {pack.emojis.length} emoji{pack.sourceName && pack.sourceName !== pack.name ? ` · from ${pack.sourceName}` : ""}{pack.subscribers != null ? ` · ${pack.subscribers} using it` : ""}
          </Text>
        </View>
        <Pill
          label={pack.subscribed ? "Using" : "Use"}
          kind={pack.subscribed ? "secondary" : "primary"}
          onPress={() => e.setSubscribed(pack, !pack.subscribed).catch((err) => toast(errorText(err, "Couldn't change it.")))}
        />
      </Pressable>
      {open ? (
        <View style={{ borderTopWidth: 1, borderTopColor: t.c.bg }}>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: t.s(10), padding: t.s(14) }}>
            {pack.emojis.map((x) => {
              const fav = e.favourites.includes(emojiToken(x)) || e.favourites.includes(x.id);
              return (
                <Pressable
                  key={x.id}
                  onPress={() => e.toggleFavourite(emojiToken(x))}
                  onLongPress={pack.canManage ? () => remove(x.id, x.name) : undefined}
                  accessibilityLabel={`${x.name}${fav ? ", favorite" : ""}`}
                  style={{ alignItems: "center", width: t.s(56), padding: t.s(4), borderRadius: t.s(10), backgroundColor: fav ? t.c.accent + "33" : "transparent" }}
                >
                  <Image source={{ uri: x.url }} style={{ width: t.s(32), height: t.s(32) }} contentFit="contain" />
                  <Text style={{ color: t.c.textFaint, fontSize: t.f(10), marginTop: 2 }} numberOfLines={1}>{x.name}</Text>
                </Pressable>
              );
            })}
          </View>
          {pack.canManage ? (
            <>
              <Field label="New emoji name (optional)" value={name} onChangeText={setName} autoCapitalize="none" placeholder="partyowl" />
              <View style={{ flexDirection: "row", gap: t.s(8), padding: t.s(12) }}>
                {busy ? <ActivityIndicator color={t.c.accent} /> : <Pill label="Add emoji from photos" icon="add" kind="primary" onPress={add} />}
              </View>
              <Text style={{ color: t.c.textFaint, fontSize: t.f(12), paddingHorizontal: t.s(14), paddingBottom: t.s(12) }}>Hold an emoji to remove it from this pack.</Text>
            </>
          ) : null}
        </View>
      ) : null}
    </Section>
  );
}
