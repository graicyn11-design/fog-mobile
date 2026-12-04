// Forward a message to DMs and channels, with an optional note (like Flackle's Forward).

import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useMemo, useState } from "react";
import { Pressable, SectionList, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Avatar, Button, Icon } from "../components/ui";
import { forwardMessage, type ForwardTarget } from "../lib/extras";
import { useChat } from "../lib/store";
import { useTheme } from "../lib/theme/useTheme";
import { toast } from "../lib/toast";

export default function ForwardScreen() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { message } = useLocalSearchParams<{ message: string }>();
  const conversations = useChat((s) => s.conversations);
  const servers = useChat((s) => s.servers);
  const channels = useChat((s) => s.channels);
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<Record<string, ForwardTarget>>({});
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  const sections = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const dms = conversations
      .filter((c) => !needle || c.name.toLowerCase().includes(needle))
      .map((c) => ({ key: `d:${c.id}`, label: c.name, sub: c.members.length > 2 ? "Group" : "DM", avatar: c.avatarUrl, target: { kind: "dm", conversationId: c.id } as ForwardTarget }));
    const chans = servers.flatMap((sv) =>
      (channels[sv.id] ?? [])
        .filter((c) => c.kind === "text" && (!needle || c.name.toLowerCase().includes(needle) || sv.name.toLowerCase().includes(needle)))
        .map((c) => ({ key: `c:${sv.id}:${c.id}`, label: `#${c.name}`, sub: sv.name, avatar: sv.iconUrl, target: { kind: "channel", serverId: sv.id, channelId: c.id } as ForwardTarget }))
    );
    return [
      { title: "Direct messages", data: dms },
      { title: "Channels", data: chans },
    ].filter((s) => s.data.length);
  }, [q, conversations, servers, channels]);

  const send = async () => {
    const targets = Object.values(picked);
    if (!targets.length || !message) return;
    setBusy(true);
    try {
      await forwardMessage(message, targets, note.trim());
      toast(targets.length === 1 ? "Forwarded" : `Forwarded to ${targets.length} chats`);
      router.back();
    } catch {
      toast("Couldn't forward this message.");
    } finally {
      setBusy(false);
    }
  };

  const count = Object.keys(picked).length;
  return (
    <View style={{ flex: 1, backgroundColor: t.c.bg }}>
      <Stack.Screen options={{ title: "Forward" }} />
      <View style={{ flexDirection: "row", alignItems: "center", gap: t.s(8), margin: t.s(12), paddingHorizontal: t.s(12), height: t.s(42), borderRadius: t.s(12), backgroundColor: t.c.surface }}>
        <Icon name="search" size={17} color={t.c.textFaint} />
        <TextInput value={q} onChangeText={setQ} placeholder="Search chats" placeholderTextColor={t.c.textFaint} style={{ flex: 1, color: t.c.text, fontSize: t.f(15) }} accessibilityLabel="Search chats" />
      </View>
      <SectionList
        sections={sections}
        keyExtractor={(x) => x.key}
        stickySectionHeadersEnabled={false}
        renderSectionHeader={({ section }) => <Text style={{ color: t.c.textFaint, fontSize: t.f(12), fontWeight: "800", paddingHorizontal: t.s(16), paddingTop: t.s(10), paddingBottom: t.s(4) }}>{section.title.toUpperCase()}</Text>}
        renderItem={({ item }) => {
          const on = !!picked[item.key];
          return (
            <Pressable
              onPress={() => setPicked((p) => { const n = { ...p }; if (on) delete n[item.key]; else n[item.key] = item.target; return n; })}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on }}
              style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: t.s(12), paddingHorizontal: t.s(16), paddingVertical: t.s(8), backgroundColor: pressed ? t.c.surfaceAlt : "transparent" })}
            >
              <Avatar name={item.label.replace(/^#/, "")} url={item.avatar} size={34} square={item.target.kind === "channel"} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={{ color: t.c.text, fontSize: t.f(15), fontWeight: "600" }} numberOfLines={1}>{item.label}</Text>
                <Text style={{ color: t.c.textFaint, fontSize: t.f(12) }} numberOfLines={1}>{item.sub}</Text>
              </View>
              <Icon name={on ? "checkmark-circle" : "ellipse-outline"} size={24} color={on ? t.c.accent : t.c.textFaint} />
            </Pressable>
          );
        }}
      />
      <View style={{ padding: t.s(12), paddingBottom: insets.bottom + t.s(12), gap: t.s(8), borderTopWidth: 1, borderTopColor: t.c.border, backgroundColor: t.c.surface }}>
        <TextInput value={note} onChangeText={setNote} placeholder="Add a note (optional)" placeholderTextColor={t.c.textFaint} style={{ color: t.c.text, fontSize: t.f(15), backgroundColor: t.c.bg, borderRadius: t.s(10), paddingHorizontal: t.s(12), height: t.s(42) }} accessibilityLabel="Note" />
        <Button title={busy ? "Sending…" : count ? `Send to ${count}` : "Pick where to send it"} icon="arrow-redo" onPress={send} disabled={!count || busy} />
      </View>
    </View>
  );
}
