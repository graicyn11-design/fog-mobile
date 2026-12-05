// Long-press menu for a channel: mark read, mute, notification settings, copy ID, and for people
// who can manage channels, edit (name and topic) and delete. Also "Create channel".

import * as Clipboard from "expo-clipboard";
import { useEffect, useState } from "react";
import { router } from "expo-router";
import { Alert, Modal, Platform, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { bulkDelete, errorText, SLOWMODE, updateChannelExtras } from "../lib/admin";
import { CHANNEL_ICON_CHOICES } from "../lib/channelIcons";
import { can, createChannel, deleteChannel, PERM, setChannelLevel, setChannelMuted, updateChannel, useChannelPrefs, usePerms, type ChannelLevel } from "../lib/extras";
import type { Channel, Id } from "../lib/flackle/types";
import { pluginOn } from "../lib/fog";
import { markChannelRead } from "../lib/social";
import { useTheme } from "../lib/theme/useTheme";
import { toast } from "../lib/toast";
import { Sheet, type SheetAction } from "./Sheet";
import { Button, Icon, type IconName } from "./ui";

export function ChannelMenu({ channel, onClose }: { channel: Channel | null; onClose: () => void }) {
  const t = useTheme();
  const [page, setPage] = useState<"main" | "mute" | "notify" | "purge">("main");
  const [editing, setEditing] = useState<Channel | null>(null);
  const [shown, setShown] = useState<Channel | null>(null);
  const perms = usePerms((s) => (channel ? s.bySrv[channel.serverId] : undefined));
  const prefs = useChannelPrefs((s) => (channel ? s.byKey[`c:${channel.serverId}:${channel.id}`] : undefined));
  useEffect(() => {
    if (channel) {
      setShown(channel);
      setPage("main");
    }
  }, [channel]);
  const c = channel ?? shown;
  const muted = !!prefs?.mutedUntil && prefs.mutedUntil > Date.now();
  const reopen = (p: "mute" | "notify" | "purge") => setTimeout(() => { setShown(c); setPage(p); }, 250);

  let actions: SheetAction[] = [];
  if (c && page === "mute")
    actions = ([["For 15 minutes", 15], ["For 1 hour", 60], ["For 8 hours", 480], ["For 1 day", 1440], ["For 1 week", 10080], ["Until I turn it back on", Infinity]] as [string, number][]).map(
      ([label, min]) => ({ label, icon: "notifications-off-outline" as IconName, onPress: () => setChannelMuted(c.serverId, c.id, min).then(() => toast(`Muted #${c.name}`)) })
    );
  else if (c && page === "notify")
    actions = ([["Use server default", "default"], ["All messages", "all"], ["Only @mentions", "mentions"], ["Nothing", "nothing"]] as [string, ChannelLevel][]).map(([label, level]) => ({
      label: label + ((prefs?.level ?? "default") === level ? "  ✓" : ""),
      icon: (level === "all" ? "notifications" : level === "mentions" ? "at" : level === "nothing" ? "notifications-off" : "options-outline") as IconName,
      onPress: () => setChannelLevel(c.serverId, c.id, level),
    }));
  else if (c && page === "purge")
    actions = [10, 25, 50, 100].map((n) => ({
      label: `Delete the last ${n} messages`,
      icon: "trash-outline" as IconName,
      danger: true,
      onPress: () => {
        const go = () => bulkDelete(c.serverId, c.id, n, "").then(() => toast(`Deleted the last ${n} messages`)).catch((e) => toast(errorText(e, "Couldn't delete them. You may need the Delete many messages permission.")));
        if (Platform.OS === "web") return void go();
        Alert.alert(`Delete the last ${n} messages in #${c.name}?`, "They're gone for everyone. This can't be undone.", [{ text: "Cancel", style: "cancel" }, { text: "Delete", style: "destructive", onPress: () => void go() }]);
      },
    }));
  else if (c) {
    actions = [
      { label: "Mark as read", icon: "checkmark-done-outline", onPress: () => markChannelRead(c.serverId, c.id) },
      muted
        ? { label: "Unmute channel", icon: "notifications-outline", onPress: () => setChannelMuted(c.serverId, c.id, null).then(() => toast(`Unmuted #${c.name}`)) }
        : { label: "Mute channel…", icon: "notifications-off-outline", onPress: () => reopen("mute") },
      { label: "Notification settings…", icon: "options-outline", onPress: () => reopen("notify") },
      { label: "Copy channel ID", icon: "finger-print-outline", onPress: () => Clipboard.setStringAsync(c.id).then(() => toast("Copied channel ID")) },
    ];
    if (can(perms, PERM.MANAGE_ROLES) || can(perms, PERM.MANAGE_PERMISSIONS))
      actions.push({ label: "Permissions", icon: "key-outline", onPress: () => router.push({ pathname: "/channel-permissions/[serverId]/[kind]/[id]", params: { serverId: c.serverId, kind: "channel", id: c.id } }) });
    if (c.kind === "text" && can(perms, PERM.BULK_DELETE)) actions.push({ label: "Delete recent messages…", icon: "trash-bin-outline", danger: true, onPress: () => reopen("purge") });
    if (can(perms, PERM.MANAGE_CHANNELS)) {
      actions.push({ label: "Edit channel", icon: "create-outline", onPress: () => setTimeout(() => setEditing(c), 250) });
      actions.push({
        label: "Delete channel",
        icon: "trash-outline",
        danger: true,
        onPress: () => {
          const go = () => deleteChannel(c.serverId, c.id).then(() => toast(`Deleted #${c.name}`)).catch(() => toast("Couldn't delete the channel."));
          if (Platform.OS === "web") return void go();
          Alert.alert(`Delete #${c.name}?`, "Its messages are gone for everyone. This can't be undone.", [
            { text: "Cancel", style: "cancel" },
            { text: "Delete", style: "destructive", onPress: () => void go() },
          ]);
        },
      });
    }
  }

  return (
    <>
      <Sheet
        visible={!!channel}
        onClose={onClose}
        header={c ? <Text style={{ color: t.c.text, fontSize: t.f(16), fontWeight: "800" }}>{page === "mute" ? `Mute #${c.name}` : page === "notify" ? "Notification settings" : page === "purge" ? `Delete recent messages in #${c.name}` : `#${c.name}`}</Text> : undefined}
        actions={actions}
      />
      <ChannelEditor
        visible={!!editing}
        serverId={editing?.serverId ?? ""}
        channel={editing ?? undefined}
        onClose={() => setEditing(null)}
      />
    </>
  );
}

/** Create a channel, or edit one: name, topic, icon and its color, and slowmode. */
export function ChannelEditor({ visible, serverId, channel, categoryId, onClose }: { visible: boolean; serverId: Id; channel?: Channel; categoryId?: Id; onClose: () => void }) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const [name, setName] = useState("");
  const [topic, setTopic] = useState("");
  const [kind, setKind] = useState<"text" | "voice" | "stats">("text");
  const [icon, setIcon] = useState<string | undefined>(undefined);
  const [iconColor, setIconColor] = useState<string | null>(null);
  const [slowmode, setSlowmode] = useState(0);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!visible) return;
    setName(channel?.name ?? "");
    setTopic(channel?.topic ?? "");
    setKind(channel?.kind === "voice" ? "voice" : "text");
    setIcon(channel?.icon);
    setIconColor(channel?.iconColor ?? null);
    setSlowmode(channel?.slowmode ?? 0);
  }, [visible, channel]);

  const save = async () => {
    const n = name.trim().toLowerCase().replace(/\s+/g, "-");
    if (!n) return;
    setBusy(true);
    try {
      if (channel) {
        await updateChannel(serverId, channel.id, { name: n, topic: topic.trim() });
        const extras: { slowmode?: number; icon?: string | null; iconColor?: string | null } = {};
        if (icon !== channel.icon) extras.icon = icon ?? null;
        if ((iconColor ?? undefined) !== channel.iconColor) extras.iconColor = iconColor;
        if (channel.kind === "text" && slowmode !== (channel.slowmode ?? 0)) extras.slowmode = slowmode;
        if (Object.keys(extras).length) await updateChannelExtras(serverId, channel.id, extras);
      } else await createChannel(serverId, n, kind, categoryId);
      toast(channel ? "Channel saved" : `Created #${n}`);
      onClose();
    } catch {
      toast(channel ? "Couldn't save the channel." : "Couldn't create the channel.");
    } finally {
      setBusy(false);
    }
  };

  const field = { color: t.c.text, fontSize: t.f(15), backgroundColor: t.c.surfaceAlt, borderRadius: t.s(10), paddingHorizontal: t.s(12), height: t.s(44) } as const;
  const label = (s: string) => <Text style={{ color: t.c.textMuted, fontSize: t.f(12.5), fontWeight: "700" }}>{s}</Text>;
  return (
    <Modal visible={visible} transparent animationType={pluginOn("reduceMotion") ? "none" : "fade"} onRequestClose={onClose} statusBarTranslucent>
      <Pressable style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.5)" }} onPress={onClose} accessibilityLabel="Close" />
      <View style={{ backgroundColor: t.c.surface, borderTopLeftRadius: t.s(18), borderTopRightRadius: t.s(18), paddingBottom: insets.bottom + t.s(18), width: "100%", maxWidth: 560, alignSelf: "center", maxHeight: "85%" }}>
        <ScrollView contentContainerStyle={{ padding: t.s(18), gap: t.s(12) }} keyboardShouldPersistTaps="handled">
          <Text style={{ color: t.c.text, fontSize: t.f(18), fontWeight: "800" }}>{channel ? `Edit #${channel.name}` : "Create channel"}</Text>
          {!channel ? (
            <View style={{ flexDirection: "row", gap: t.s(8) }}>
              {(["text", "voice", "stats"] as const).map((k) => (
                <Pressable key={k} onPress={() => setKind(k)} accessibilityRole="radio" accessibilityState={{ selected: kind === k }} style={{ flex: 1, flexDirection: "row", gap: t.s(8), alignItems: "center", justifyContent: "center", height: t.s(42), borderRadius: t.s(10), backgroundColor: kind === k ? t.c.accent : t.c.surfaceAlt }}>
                  <Icon name={k === "text" ? "chatbox-outline" : k === "voice" ? "volume-medium-outline" : "stats-chart-outline"} size={18} color={kind === k ? "#fff" : t.c.text} />
                  <Text style={{ color: kind === k ? "#fff" : t.c.text, fontWeight: "700", fontSize: t.f(14) }}>{k === "text" ? "Text" : k === "voice" ? "Voice" : "Stats"}</Text>
                </Pressable>
              ))}
            </View>
          ) : null}
          {!channel && kind === "stats" ? (
            <Text style={{ color: t.c.textMuted, fontSize: t.f(13), lineHeight: t.f(18) }}>A stats channel shows the server's activity: members online, a calendar and a punch card.</Text>
          ) : null}
          <TextInput value={name} onChangeText={setName} placeholder="channel-name" placeholderTextColor={t.c.textFaint} autoCapitalize="none" style={field} accessibilityLabel="Channel name" />
          {channel && channel.kind === "text" ? (
            <TextInput value={topic} onChangeText={setTopic} placeholder="Topic (optional)" placeholderTextColor={t.c.textFaint} style={field} accessibilityLabel="Channel topic" />
          ) : null}
          {channel ? (
            <>
              {label("Icon")}
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: t.s(8) }}>
                <Pressable onPress={() => setIcon(undefined)} accessibilityLabel="Default icon" style={{ width: t.s(40), height: t.s(40), borderRadius: t.s(10), alignItems: "center", justifyContent: "center", backgroundColor: !icon ? t.c.accent + "40" : t.c.surfaceAlt }}>
                  <Icon name={channel.kind === "voice" ? "volume-medium-outline" : "chatbox-outline"} size={20} color={t.c.textMuted} />
                </Pressable>
                {CHANNEL_ICON_CHOICES.map((c) => (
                  <Pressable key={c.name} onPress={() => setIcon(c.name)} accessibilityLabel={c.name.replace(/Icon$/, "")} style={{ width: t.s(40), height: t.s(40), borderRadius: t.s(10), alignItems: "center", justifyContent: "center", backgroundColor: icon === c.name ? t.c.accent + "40" : t.c.surfaceAlt }}>
                    <Icon name={c.icon as IconName} size={20} color={iconColor ?? t.c.text} />
                  </Pressable>
                ))}
              </ScrollView>
              {label("Icon color")}
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: t.s(8) }}>
                {[null, "#7c3aed", "#5865f2", "#009bff", "#22d3ee", "#1abc9c", "#3ba55d", "#a6ff89", "#f1c40f", "#faa61a", "#e74c3c", "#e91e63", "#ffffff"].map((c) => (
                  <Pressable key={c ?? "none"} onPress={() => setIconColor(c)} accessibilityLabel={c ?? "No color"} style={{ width: t.s(30), height: t.s(30), borderRadius: t.s(15), backgroundColor: c ?? t.c.surfaceAlt, borderWidth: iconColor === c ? 3 : 1, borderColor: iconColor === c ? t.c.text : t.c.border, alignItems: "center", justifyContent: "center" }}>
                    {c ? null : <Icon name="close" size={14} color={t.c.textMuted} />}
                  </Pressable>
                ))}
              </View>
              {channel.kind === "text" ? (
                <>
                  {label("Slowmode")}
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: t.s(6) }}>
                    {SLOWMODE.map(([sec, l]) => (
                      <Pressable key={sec} onPress={() => setSlowmode(sec)} style={{ paddingHorizontal: t.s(12), height: t.s(34), borderRadius: t.s(10), justifyContent: "center", backgroundColor: slowmode === sec ? t.c.accent : t.c.surfaceAlt }}>
                        <Text style={{ color: slowmode === sec ? "#fff" : t.c.text, fontWeight: "700", fontSize: t.f(13) }}>{l}</Text>
                      </Pressable>
                    ))}
                  </ScrollView>
                </>
              ) : null}
            </>
          ) : null}
          <Button title={busy ? "Saving…" : channel ? "Save" : "Create"} icon="checkmark" onPress={save} disabled={busy || !name.trim()} />
        </ScrollView>
      </View>
    </Modal>
  );
}
