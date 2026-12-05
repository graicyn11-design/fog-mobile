// Channels and categories: make, rename and delete categories, and move channels between them.

import { Stack, useLocalSearchParams } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { Alert, Platform, Text, View } from "react-native";

import { ChannelEditor } from "../../components/ChannelMenu";
import { Field, FormScreen, Row, Section } from "../../components/Form";
import { Sheet } from "../../components/Sheet";
import { Button } from "../../components/ui";
import { createCategory, deleteCategory, errorText, moveChannel, renameCategory, reorderCategories, reorderChannels, setCategoryImage, setCategoryImageLook } from "../../lib/admin";
import { channelIcon } from "../../lib/channelIcons";
import { pickImage } from "../../lib/util/pickImage";
import { useRouter } from "expo-router";
import { Pressable } from "react-native";
import { Icon, type IconName } from "../../components/ui";
import type { Channel } from "../../lib/flackle/types";
import { useChat } from "../../lib/store";
import { useTheme } from "../../lib/theme/useTheme";
import { toast } from "../../lib/toast";

const ICON = { text: "chatbox-outline", voice: "volume-medium-outline", stats: "stats-chart-outline", other: "ellipse-outline", category: "folder-outline" } as const;

export default function ChannelsScreen() {
  const t = useTheme();
  const router = useRouter();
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

  // Move a channel up or down within its group, or a category up or down.
  const moveIn = (list: Channel[], c: Channel, d: number) => {
    const i = list.indexOf(c), j = i + d;
    if (i < 0 || j < 0 || j >= list.length) return;
    const next = [...list];
    [next[i], next[j]] = [next[j], next[i]];
    const base = Math.min(...list.map((x) => x.position));
    reorderChannels(serverId, next.map((x, n) => ({ id: x.id, position: base + n, categoryId: x.parentId && cats.some((k) => k.id === x.parentId) ? x.parentId : null }))).catch((e) => toast(errorText(e, "Couldn't move it.")));
  };
  const moveCat = (k: Channel, d: number) => {
    const ids = cats.map((x) => x.id);
    const i = ids.indexOf(k.id), j = i + d;
    if (j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    reorderCategories(serverId, ids).catch((e) => toast(errorText(e, "Couldn't move it.")));
  };
  const arrows = (up: () => void, down: () => void, first: boolean, last: boolean) => (
    <View style={{ flexDirection: "row", gap: t.s(2) }}>
      <Pressable onPress={up} disabled={first} hitSlop={6} accessibilityLabel="Move up" style={{ padding: t.s(6), opacity: first ? 0.25 : 1 }}>
        <Icon name="arrow-up" size={18} color={t.c.textMuted} />
      </Pressable>
      <Pressable onPress={down} disabled={last} hitSlop={6} accessibilityLabel="Move down" style={{ padding: t.s(6), opacity: last ? 0.25 : 1 }}>
        <Icon name="arrow-down" size={18} color={t.c.textMuted} />
      </Pressable>
    </View>
  );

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
            <Row
              icon="folder-outline"
              label="Category settings"
              note="Name, picture, permissions"
              onPress={() => setMenu(cat)}
              right={arrows(() => moveCat(cat, -1), () => moveCat(cat, 1), cats[0]?.id === cat.id, cats[cats.length - 1]?.id === cat.id)}
            />
          ) : null}
          {list.length ? (
            list.map((c, i) => (
              <Row
                key={c.id}
                left={<Icon name={(channelIcon(c.icon) ?? ICON[c.kind]) as IconName} size={20} color={c.iconColor ?? t.c.textMuted} />}
                label={c.kind === "voice" ? c.name : `#${c.name}`}
                note={c.slowmode ? `Slowmode ${c.slowmode}s` : "Tap to edit, move or set permissions"}
                onPress={() => setMenu(c)}
                right={arrows(() => moveIn(list, c, -1), () => moveIn(list, c, 1), i === 0, i === list.length - 1)}
              />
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
                { label: "Permissions", icon: "key-outline", onPress: () => router.push({ pathname: "/channel-permissions/[serverId]/[kind]/[id]", params: { serverId, kind: "category", id: menu.id } }) },
                {
                  label: "Category picture",
                  icon: "image-outline",
                  onPress: () =>
                    pickImage([3, 1]).then((f) => f && setCategoryImage(serverId, menu.id, f).then(() => toast("Picture set")).catch((e) => toast(errorText(e, "Couldn't set it. Category pictures need lifts.")))),
                },
                { label: "Picture: half see-through", icon: "contrast-outline", onPress: () => setCategoryImageLook(serverId, menu.id, { opacity: 50, enabled: true }).catch(() => toast("Couldn't change it.")) },
                { label: "Picture: solid", icon: "square-outline", onPress: () => setCategoryImageLook(serverId, menu.id, { opacity: 100, enabled: true }).catch(() => toast("Couldn't change it.")) },
                { label: "Remove picture", icon: "close-circle-outline", onPress: () => setCategoryImage(serverId, menu.id, null).then(() => toast("Picture removed")).catch(() => toast("Couldn't remove it.")) },
                { label: "Delete category", icon: "trash-outline", danger: true, onPress: () => menu && removeCat(menu) },
              ]
            : [
                { label: "Edit name, topic, icon and slowmode", icon: "pencil-outline", onPress: () => setEditing(menu) },
                { label: "Permissions", icon: "key-outline", onPress: () => menu && router.push({ pathname: "/channel-permissions/[serverId]/[kind]/[id]", params: { serverId, kind: "channel", id: menu.id } }) },
                { label: "Move to a category", icon: "folder-open-outline", onPress: () => setMoving(menu) },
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
