// Channels and categories: make, rename and delete categories, and move channels between them.

import { Stack, useLocalSearchParams } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { Alert, Platform, Text, View } from "react-native";

import { ChannelEditor } from "../../components/ChannelMenu";
import { Field, FormScreen, Row, Section } from "../../components/Form";
import { Sheet } from "../../components/Sheet";
import { Button } from "../../components/ui";
import { createCategory, deleteCategory, errorText, moveChannel, renameCategory } from "../../lib/admin";
import type { Channel } from "../../lib/flackle/types";
import { useChat } from "../../lib/store";
import { useTheme } from "../../lib/theme/useTheme";
import { toast } from "../../lib/toast";

const ICON = { text: "chatbox-outline", voice: "volume-medium-outline", stats: "stats-chart-outline", other: "ellipse-outline", category: "folder-outline" } as const;

export default function ChannelsScreen() {
  const t = useTheme();
  const { serverId } = useLocalSearchParams<{ serverId: string }>();
  const list = useChat((s) => s.channels[serverId]);
  const channels = useMemo(() => list ?? [], [list]);
  const [newCat, setNewCat] = useState("");
  const [menu, setMenu] = useState<Channel | null>(null);
  const [moving, setMoving] = useState<Channel | null>(null);
  const [renaming, setRenaming] = useState<Channel | null>(null);
  const [renameTo, setRenameTo] = useState("");
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<Channel | null>(null);

  useEffect(() => {
    void useChat.getState().loadChannels(serverId, true);
  }, [serverId]);

  const cats = useMemo(() => channels.filter((c) => c.kind === "category"), [channels]);
  const groups = useMemo(() => {
    const leaf = channels.filter((c) => c.kind !== "category");
    return [
      { cat: null as Channel | null, list: leaf.filter((c) => !c.parentId || !cats.some((k) => k.id === c.parentId)) },
      ...cats.map((k) => ({ cat: k as Channel | null, list: leaf.filter((c) => c.parentId === k.id) })),
    ];
  }, [channels, cats]);

  const addCat = () => {
    const n = newCat.trim();
    if (!n) return;
    createCategory(serverId, n).then(() => { setNewCat(""); toast("Category created"); }).catch((e) => toast(errorText(e, "Couldn't create the category.")));
  };

  const removeCat = (k: Channel) => {
    const go = () => deleteCategory(serverId, k.id).then(() => toast("Category deleted")).catch((e) => toast(errorText(e, "Couldn't delete the category.")));
    if (Platform.OS === "web") return void go();
    Alert.alert(`Delete ${k.name}?`, "Its channels stay, outside any category.", [{ text: "Cancel", style: "cancel" }, { text: "Delete", style: "destructive", onPress: go }]);
  };

  return (
    <FormScreen>
      <Stack.Screen options={{ title: "Channels" }} />
      <View style={{ paddingHorizontal: t.s(14), paddingTop: t.s(14) }}>
        <Button title="Create channel" icon="add" onPress={() => setCreating(true)} />
      </View>
      <Section title="New category">
        <Field label="Category name" value={newCat} onChangeText={setNewCat} placeholder="e.g. Hangouts" onSubmitEditing={addCat} returnKeyType="done" />
        <View style={{ padding: t.s(12) }}>
          <Button title="Create category" kind="secondary" icon="folder-outline" onPress={addCat} disabled={!newCat.trim()} />
        </View>
      </Section>
      {renaming ? (
        <Section title={`Rename ${renaming.name}`}>
          <Field label="New name" value={renameTo} onChangeText={setRenameTo} autoFocus />
          <View style={{ padding: t.s(12), flexDirection: "row", gap: t.s(8) }}>
            <Button title="Cancel" kind="secondary" style={{ flex: 1 }} onPress={() => setRenaming(null)} />
            <Button
              title="Rename"
              style={{ flex: 1 }}
              disabled={!renameTo.trim()}
              onPress={() => {
                const k = renaming;
                setRenaming(null);
                renameCategory(serverId, k.id, renameTo.trim()).catch((e) => toast(errorText(e, "Couldn't rename it.")));
              }}
            />
          </View>
        </Section>
      ) : null}
      {groups.filter(({ cat, list }) => cat || list.length).map(({ cat, list }) => (
        <Section key={cat?.id ?? "loose"} title={cat ? cat.name : "Not in a category"}>
          {cat ? (
            <Row icon="create-outline" label="Rename or delete category" onPress={() => setMenu(cat)} />
          ) : null}
          {list.length ? (
            list.map((c) => (
              <Row key={c.id} icon={ICON[c.kind]} label={c.kind === "voice" ? c.name : `#${c.name}`} note="Tap to move or edit" onPress={() => setMenu(c)} />
            ))
          ) : (
            <Text style={{ color: t.c.textFaint, padding: t.s(16), fontSize: t.f(13.5) }}>No channels</Text>
          )}
        </Section>
      ))}

      <Sheet
        visible={!!menu}
        onClose={() => setMenu(null)}
        header={<Text style={{ color: t.c.text, fontSize: t.f(16), fontWeight: "800" }}>{menu?.name}</Text>}
        actions={
          menu?.kind === "category"
            ? [
                { label: "Rename", icon: "pencil-outline", onPress: () => { setRenaming(menu); setRenameTo(menu.name); } },
                { label: "Delete category", icon: "trash-outline", danger: true, onPress: () => menu && removeCat(menu) },
              ]
            : [
                { label: "Move to a category", icon: "folder-open-outline", onPress: () => setMoving(menu) },
                { label: "Edit name and topic", icon: "pencil-outline", onPress: () => setEditing(menu) },
              ]
        }
      />
      <Sheet
        visible={!!moving}
        onClose={() => setMoving(null)}
        header={<Text style={{ color: t.c.text, fontSize: t.f(16), fontWeight: "800" }}>Move {moving?.name} to</Text>}
        actions={[
          { label: "No category", icon: "remove-circle-outline", onPress: () => moving && moveChannel(serverId, moving.id, null).catch((e) => toast(errorText(e, "Couldn't move it."))) },
          ...cats.map((k) => ({ label: k.name, icon: "folder-outline" as const, onPress: () => moving && moveChannel(serverId, moving.id, k.id).catch((e) => toast(errorText(e, "Couldn't move it."))) })),
        ]}
      />
      <ChannelEditor visible={creating} serverId={serverId} onClose={() => setCreating(false)} />
      <ChannelEditor visible={!!editing} serverId={serverId} channel={editing ?? undefined} onClose={() => setEditing(null)} />
    </FormScreen>
  );
}
