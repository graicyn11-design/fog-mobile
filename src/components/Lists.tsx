// Server rail, channel list and DM list.

import AsyncStorage from "@react-native-async-storage/async-storage";
import { useEffect, useMemo, useState } from "react";
import { Alert, FlatList, Platform, Pressable, RefreshControl, ScrollView, SectionList, Text, TextInput, View } from "react-native";

import { router } from "expo-router";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import type { Channel, Conversation, Id, Server } from "../lib/flackle/types";
import { useSettings } from "../lib/settings";
import { serverUnread, useChat } from "../lib/store";
import { previewOf } from "../lib/flackle/gifs";
import { useTheme } from "../lib/theme/useTheme";
import { shortStamp } from "../lib/util/format";
import { useVoice } from "../lib/voice";
import { usePeople } from "../lib/members";
import { createInvite, leaveGroup, markChannelRead, markServerRead, setDmMuted, setServerLevel, setServerMuted } from "../lib/social";
import * as Clipboard from "expo-clipboard";
import { Share } from "react-native";
import { Sheet, type SheetAction } from "./Sheet";
import { ChannelEditor, ChannelMenu } from "./ChannelMenu";
import { can, leaveServer, loadChannelSettings, loadPerms, PERM, useChannelPrefs, usePerms } from "../lib/extras";
import { toast } from "../lib/toast";
import { createServerFolder, deleteServerFolder, editServerFolder, FOLDER_COLORS, moveServerToFolder } from "../lib/account";
import type { ServerFolder } from "../lib/flackle/types";
import { channelIcon } from "../lib/channelIcons";
import { Prompt } from "./Prompt";
import { Avatar, Badge, Button, EmptyState, Icon, Loading, PresenceAvatar, type IconName } from "./ui";

/** Which server folders are open (kept between launches, like Discord). */
const useOpenFolders = create<{ open: Record<string, boolean>; toggle(id: string): void }>()(
  persist(
    (set) => ({ open: {}, toggle: (id) => set((s) => ({ open: { ...s.open, [id]: !s.open[id] } })) }),
    { name: "flackle.folders.v1", storage: createJSONStorage(() => AsyncStorage) }
  )
);

/** A folder's color with some transparency, for its background. */
function tint(color: string | undefined, fallback: string, alpha: number) {
  const c = color && /^#[0-9a-f]{6}$/i.test(color) ? color : fallback;
  if (!/^#[0-9a-f]{6}$/i.test(c)) return c;
  return c + Math.round(alpha * 255).toString(16).padStart(2, "0");
}

function RailServer({ server, active, unreadCount, pings, onPress, onLongPress, muted }: { server: Server; active: boolean; unreadCount: number; pings: number; onPress: () => void; onLongPress?: () => void; muted?: boolean }) {
  const t = useTheme();
  const size = 48;
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      delayLongPress={350}
      accessibilityRole="button"
      accessibilityLabel={`${server.name}${pings ? `, ${pings} ${pings === 1 ? "mention" : "mentions"}` : unreadCount ? ", unread messages" : ""}`}
      accessibilityState={{ selected: active }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", opacity: muted && !active ? 0.45 : 1 }}>
        <View style={{ position: "absolute", left: -t.s(12), width: 4, borderRadius: 2, height: active ? t.s(36) : unreadCount && !muted ? t.s(8) : 0, backgroundColor: t.c.text }} />
        <View style={{ borderRadius: t.s(16), borderWidth: 2, borderColor: active ? t.c.accent : "transparent", padding: 2 }}>
          <Avatar name={server.name} url={server.iconUrl} size={size - 6} square />
        </View>
        {pings ? (
          <View style={{ position: "absolute", right: -t.s(4), bottom: -t.s(2) }}>
            <Badge count={pings} />
          </View>
        ) : null}
      </View>
    </Pressable>
  );
}

/** Server icons down the left edge, with folders, in the same order as on Flackle. */
export function ServerRail() {
  const t = useTheme();
  const servers = useChat((s) => s.servers);
  const rail = useChat((s) => s.rail);
  const selected = useChat((s) => s.selectedServerId);
  const select = useChat((s) => s.selectServer);
  const unread = useChat((s) => s.unread);
  const mentions = useChat((s) => s.mentions);
  const open = useOpenFolders((s) => s.open);
  const allPrefs = useChat((s) => s.serverPrefs);
  const toggle = useOpenFolders((s) => s.toggle);
  const byId = useMemo(() => new Map(servers.map((s) => [s.id, s])), [servers]);
  const items = rail.length ? rail : servers.map((s) => ({ kind: "server" as const, id: s.id }));
  const size = 48;

  const serverButton = (id: Id) => {
    const s = byId.get(id);
    if (!s) return null;
    // Like Discord: a small pill for unread, a red number only for pings.
    return <RailServer key={id} server={s} active={id === selected} unreadCount={serverUnread(unread, id)} pings={serverUnread(mentions, id)} onPress={() => select(id)} onLongPress={() => setMenuFor(s)} muted={(allPrefs[id]?.mutedUntil ?? 0) > Date.now()} />;
  };
  const [menuFor, setMenuFor] = useState<Server | null>(null);
  const [menuPage, setMenuPage] = useState<"main" | "mute" | "notify" | "folder">("main");
  // Folders: long-press a folder to rename, recolor or remove it; servers move in and out from
  // their own menu ("Move to folder").
  const [folderMenu, setFolderMenu] = useState<ServerFolder | null>(null);
  const [folderPage, setFolderPage] = useState<"main" | "color">("main");
  const [naming, setNaming] = useState<{ folder?: ServerFolder; serverId?: Id } | null>(null);
  const folders = items.filter((i): i is { kind: "folder"; folder: ServerFolder } => i.kind === "folder").map((i) => i.folder);
  const me = useChat((s) => s.me);
  const prefs = useChat((s) => (menuFor ? s.serverPrefs[menuFor.id] : undefined));
  const menuPerms = usePerms((s) => (menuFor ? s.bySrv[menuFor.id] : undefined));
  useEffect(() => {
    if (menuFor) void loadPerms(menuFor.id);
  }, [menuFor]);
  const mutedNow = !!prefs?.mutedUntil && prefs.mutedUntil > Date.now();
  const closeMenu = () => {
    setMenuFor(null);
    setMenuPage("main");
  };
  const inFolder = menuFor ? folders.find((f) => f.serverIds.includes(menuFor.id)) : undefined;
  const menuActions: SheetAction[] = !menuFor
    ? []
    : menuPage === "folder"
      ? [
          ...folders.filter((f) => f.id !== inFolder?.id).map((f) => ({ label: f.name || "Folder", icon: "folder-outline" as IconName, onPress: () => moveServerToFolder(menuFor.id, f.id).catch(() => toast("Couldn't move it.")) })),
          { label: "New folder…", icon: "add-circle-outline" as IconName, onPress: () => setTimeout(() => setNaming({ serverId: menuFor.id }), 250) },
          ...(inFolder ? [{ label: `Take out of ${inFolder.name || "folder"}`, icon: "exit-outline" as IconName, onPress: () => moveServerToFolder(menuFor.id, null).catch(() => toast("Couldn't move it.")) }] : []),
        ]
    : menuPage === "mute"
      ? ([
          ["For 15 minutes", 15],
          ["For 1 hour", 60],
          ["For 8 hours", 480],
          ["For 1 day", 1440],
          ["For 1 week", 10080],
          ["Until I turn it back on", Infinity],
        ] as [string, number][]).map(([label, min]) => ({ label, icon: "notifications-off-outline" as IconName, onPress: () => setServerMuted(menuFor.id, min).then(() => toast(`Muted ${menuFor.name}`)) }))
      : menuPage === "notify"
        ? ([
            ["All messages", "all"],
            ["Only @mentions", "mentions"],
            ["Nothing", "nothing"],
          ] as [string, "all" | "mentions" | "nothing"][]).map(([label, level]) => ({
            label: label + ((prefs?.level ?? "mentions") === level ? "  ✓" : ""),
            icon: (level === "all" ? "notifications" : level === "mentions" ? "at" : "notifications-off") as IconName,
            onPress: () => setServerLevel(menuFor.id, level),
          }))
        : [
            { label: "Mark as read", icon: "checkmark-done-outline", onPress: () => markServerRead(menuFor.id) },
            mutedNow
              ? { label: "Unmute server", icon: "notifications-outline", onPress: () => setServerMuted(menuFor.id, null).then(() => toast(`Unmuted ${menuFor.name}`)) }
              : { label: "Mute server…", icon: "notifications-off-outline", onPress: () => setTimeout(() => { setMenuFor(menuFor); setMenuPage("mute"); }, 250) },
            { label: "Notification settings…", icon: "options-outline", onPress: () => setTimeout(() => { setMenuFor(menuFor); setMenuPage("notify"); }, 250) },
            {
              label: "Invite people",
              icon: "person-add-outline",
              onPress: () =>
                createInvite(menuFor.id, useChat.getState().channels[menuFor.id]?.find((c) => c.kind === "text")?.id)
                  .then((link) => Share.share({ message: link }).catch(() => Clipboard.setStringAsync(link).then(() => toast("Invite link copied"))))
                  .catch(() => toast("Couldn't make an invite. You may not have permission.")),
            },
            ...(menuFor.ownerId === me?.id || can(menuPerms, PERM.MANAGE_SERVER) || can(menuPerms, PERM.MANAGE_ROLES) || can(menuPerms, PERM.MANAGE_CHANNELS) || can(menuPerms, PERM.VIEW_AUDIT_LOG)
              ? [{ label: "Server settings", icon: "settings-outline" as IconName, onPress: () => router.push({ pathname: "/server-settings/[serverId]", params: { serverId: menuFor.id } }) }]
              : []),
            { label: "Move to folder…", icon: "folder-open-outline", onPress: () => setTimeout(() => { setMenuFor(menuFor); setMenuPage("folder"); }, 250) },
            { label: "Lift this server", icon: "rocket-outline", onPress: () => router.push({ pathname: "/lifts", params: { server: menuFor.id } }) },
            ...(can(menuPerms, PERM.BAN) ? [{ label: "Bans", icon: "hammer-outline" as IconName, onPress: () => router.push({ pathname: "/bans/[serverId]", params: { serverId: menuFor.id } }) }] : []),
            { label: "Copy server ID", icon: "finger-print-outline", onPress: () => Clipboard.setStringAsync(menuFor.id).then(() => toast("Copied server ID")) },
            {
              label: "Leave server",
              icon: "exit-outline",
              danger: true,
              onPress: () => {
                const go = () => leaveServer(menuFor.id).then(() => toast(`Left ${menuFor.name}`)).catch(() => toast("Couldn't leave the server. Owners have to transfer it first."));
                if (Platform.OS === "web") return void go();
                Alert.alert(`Leave ${menuFor.name}?`, "You won't be able to rejoin unless you're invited again.", [
                  { text: "Cancel", style: "cancel" },
                  { text: "Leave", style: "destructive", onPress: () => void go() },
                ]);
              },
            },
          ];

  return (
    <>
    <Sheet
      visible={!!menuFor}
      onClose={closeMenu}
      header={menuFor ? <Text style={{ color: t.c.text, fontSize: t.f(16), fontWeight: "800" }}>{menuPage === "mute" ? `Mute ${menuFor.name}` : menuPage === "notify" ? "Notification settings" : menuPage === "folder" ? `Move ${menuFor.name} to` : menuFor.name}</Text> : undefined}
      actions={menuActions}
    />
    <Sheet
      visible={!!folderMenu}
      onClose={() => { setFolderMenu(null); setFolderPage("main"); }}
      header={folderMenu ? <Text style={{ color: t.c.text, fontSize: t.f(16), fontWeight: "800" }}>{folderPage === "color" ? "Folder color" : folderMenu.name || "Folder"}</Text> : undefined}
      actions={
        !folderMenu
          ? []
          : folderPage === "color"
            ? FOLDER_COLORS.map((c, i) => ({ label: ["Blurple", "Green", "Yellow", "Red", "Pink", "Purple", "Teal", "Gray"][i] ?? c, icon: (folderMenu.color === c ? "ellipse" : "ellipse-outline") as IconName, onPress: () => editServerFolder(folderMenu.id, { color: c }).catch(() => toast("Couldn't change it.")) }))
            : [
                { label: "Rename folder", icon: "pencil-outline", onPress: () => setTimeout(() => setNaming({ folder: folderMenu }), 250) },
                { label: "Change color", icon: "color-palette-outline", onPress: () => setTimeout(() => { setFolderMenu(folderMenu); setFolderPage("color"); }, 250) },
                { label: "Mark all as read", icon: "checkmark-done-outline", onPress: () => folderMenu.serverIds.forEach((id) => void markServerRead(id)) },
                { label: "Remove folder", icon: "trash-outline", danger: true, onPress: () => deleteServerFolder(folderMenu.id).then(() => toast("Folder removed. Its servers stay.")) },
              ]
      }
    />
    <Prompt
      visible={!!naming}
      title={naming?.folder ? "Rename folder" : "New folder"}
      initial={naming?.folder?.name ?? ""}
      placeholder="Folder name"
      submitLabel={naming?.folder ? "Rename" : "Create folder"}
      onClose={() => setNaming(null)}
      onSubmit={(name) => {
        const n = naming;
        if (n?.folder) editServerFolder(n.folder.id, { name }).catch(() => toast("Couldn't rename it."));
        else if (n?.serverId) createServerFolder(name, FOLDER_COLORS[folders.length % FOLDER_COLORS.length], [n.serverId]).catch(() => toast("Couldn't make the folder."));
      }}
    />
    <ScrollView
      style={{ width: t.s(72), backgroundColor: t.c.rail, flexGrow: 0 }}
      contentContainerStyle={{ alignItems: "center", paddingVertical: t.s(12), gap: t.s(10) }}
      showsVerticalScrollIndicator={false}
    >
      {items.map((item) => {
        if (item.kind === "server") return serverButton(item.id);
        const f = item.folder;
        const isOpen = !!open[f.id];
        const members = f.serverIds.map((id) => byId.get(id)).filter((x): x is Server => !!x);
        const n = f.serverIds.reduce((a, id) => a + serverUnread(unread, id), 0);
        const pings = f.serverIds.reduce((a, id) => a + serverUnread(mentions, id), 0);
        const holdsSelected = !!selected && f.serverIds.includes(selected);
        const color = tint(f.color, t.c.accent, 1);
        const label = f.name || "Folder";
        const header = (
          <Pressable
            onPress={() => toggle(f.id)}
            onLongPress={() => setFolderMenu(f)}
            delayLongPress={350}
            accessibilityRole="button"
            accessibilityLabel={`Folder ${label}, ${members.length} servers${!isOpen && pings ? `, ${pings} ${pings === 1 ? "mention" : "mentions"}` : !isOpen && n ? ", unread messages" : ""}`}
            accessibilityState={{ expanded: isOpen }}
          >
            <View style={{ flexDirection: "row", alignItems: "center" }}>
              {!isOpen ? (
                <View style={{ position: "absolute", left: -t.s(12), width: 4, borderRadius: 2, height: holdsSelected ? t.s(36) : n ? t.s(8) : 0, backgroundColor: t.c.text }} />
              ) : null}
              <View
                style={{
                  width: t.s(size - 2), height: t.s(size - 2), borderRadius: t.s(15),
                  backgroundColor: tint(f.color, t.c.accent, isOpen ? 0 : 0.28),
                  alignItems: "center", justifyContent: "center", padding: t.s(5),
                }}
              >
                {isOpen ? (
                  <Icon name="folder" size={26} color={color} />
                ) : f.emoji ? (
                  <Text style={{ fontSize: t.f(22) }} allowFontScaling={false}>{f.emoji}</Text>
                ) : (
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: t.s(3), width: t.s(36), justifyContent: "center" }}>
                    {members.slice(0, 4).map((m) => (
                      <Avatar key={m.id} name={m.name} url={m.iconUrl} size={16} square />
                    ))}
                  </View>
                )}
              </View>
              {!isOpen && pings ? (
                <View style={{ position: "absolute", right: -t.s(4), bottom: -t.s(2) }}>
                  <Badge count={pings} />
                </View>
              ) : null}
            </View>
          </Pressable>
        );
        if (!isOpen) return <View key={`folder-${f.id}`}>{header}</View>;
        return (
          <View
            key={`folder-${f.id}`}
            style={{ alignItems: "center", gap: t.s(10), paddingVertical: t.s(6), paddingHorizontal: t.s(2), borderRadius: t.s(18), backgroundColor: tint(f.color, t.c.accent, 0.16) }}
          >
            {header}
            {f.serverIds.map(serverButton)}
          </View>
        );
      })}
      <Pressable
        onPress={() => router.push("/create-server")}
        accessibilityRole="button"
        accessibilityLabel="Create a server"
        style={({ pressed }) => ({ width: t.s(size - 6), height: t.s(size - 6), borderRadius: t.s(16), backgroundColor: pressed ? t.c.success : t.c.surface, alignItems: "center", justifyContent: "center" })}
      >
        <Icon name="add" size={26} color={t.c.success} />
      </Pressable>
    </ScrollView>
    </>
  );
}

/** Channels of the selected server, grouped under their categories. */
export function ChannelList({ onOpen, activeChannelId }: { onOpen: (c: Channel) => void; activeChannelId?: Id }) {
  const t = useTheme();
  const serverId = useChat((s) => s.selectedServerId);
  const server = useChat((s) => s.servers.find((x) => x.id === s.selectedServerId));
  const channels = useChat((s) => (serverId ? s.channels[serverId] : undefined));
  const status = useChat((s) => (serverId ? s.channelsStatus[serverId] : undefined));
  const load = useChat((s) => s.loadChannels);
  const unread = useChat((s) => s.unread);
  const mentions = useChat((s) => s.mentions);
  const serversStatus = useChat((s) => s.serversStatus);
  const serversError = useChat((s) => s.serversError);
  const loadServers = useChat((s) => s.loadServers);
  const voiceStates = useVoice((s) => s.channelStates);
  const [menuFor, setMenuFor] = useState<Channel | null>(null);
  const [creating, setCreating] = useState(false);
  const chanPrefs = useChannelPrefs((s) => s.byKey);
  const perms = usePerms((s) => (serverId ? s.bySrv[serverId] : undefined));
  useEffect(() => {
    if (!serverId) return;
    void loadChannelSettings(serverId);
    void loadPerms(serverId);
  }, [serverId]);
  const myCall = useVoice((s) => (s.status !== "idle" ? s.channelId : undefined));

  const sections = useMemo(() => {
    const list = channels ?? [];
    const cats = list.filter((c) => c.kind === "category");
    const leaf = list.filter((c) => c.kind !== "category");
    const out: { title: string; data: Channel[] }[] = [];
    const loose = leaf.filter((c) => !c.parentId || !cats.some((k) => k.id === c.parentId));
    if (loose.length) out.push({ title: "", data: loose });
    for (const k of cats) {
      const data = leaf.filter((c) => c.parentId === k.id);
      if (data.length) out.push({ title: k.name, data });
    }
    return out;
  }, [channels]);

  if (serversStatus === "error") {
    return (
      <EmptyState icon="cloud-offline-outline" title="Couldn't load your servers" body={serversError}>
        <Button title="Try again" icon="refresh" onPress={loadServers} />
      </EmptyState>
    );
  }
  if (serversStatus === "ready" && !serverId) return <EmptyState icon="planet-outline" title="No servers yet" body="Servers you join on Flackle show up here." />;
  if (!serverId || (status === "loading" && !channels)) return <Loading />;

  return (
    <View style={{ flex: 1, backgroundColor: t.c.surface }}>
      <View style={{ paddingHorizontal: t.s(16), paddingTop: t.s(16), paddingBottom: t.s(10), borderBottomWidth: 1, borderBottomColor: t.c.border }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: t.s(10) }}>
          <Pressable
            style={{ flex: 1 }}
            onPress={() => router.push({ pathname: "/server-settings/[serverId]", params: { serverId } })}
            accessibilityRole="button"
            accessibilityLabel={`${server?.name ?? "Server"} settings`}
          >
            <View style={{ flexDirection: "row", alignItems: "center", gap: t.s(4) }}>
              <Text style={{ flexShrink: 1, color: t.c.text, fontSize: t.f(20), fontWeight: "800" }} numberOfLines={1}>
                {server?.name}
              </Text>
              <Icon name="chevron-forward" size={18} color={t.c.textFaint} />
            </View>
          </Pressable>
          {can(perms, PERM.MANAGE_CHANNELS) ? (
            <Pressable onPress={() => setCreating(true)} hitSlop={8} accessibilityRole="button" accessibilityLabel="Create channel">
              <Icon name="add-circle-outline" size={24} color={t.c.textMuted} />
            </Pressable>
          ) : null}
        </View>
      </View>
      <ChannelMenu channel={menuFor} onClose={() => setMenuFor(null)} />
      <ChannelEditor visible={creating} serverId={serverId} onClose={() => setCreating(false)} />
      {status === "error" ? (
        <EmptyState icon="alert-circle-outline" title="Couldn't load channels">
          <Button title="Try again" icon="refresh" onPress={() => load(serverId, true)} />
        </EmptyState>
      ) : (
        <SectionList
          sections={sections}
          keyExtractor={(c) => c.id}
          stickySectionHeadersEnabled={false}
          refreshControl={<RefreshControl refreshing={status === "loading"} onRefresh={() => load(serverId, true)} tintColor={t.c.textMuted} />}
          contentContainerStyle={{ paddingBottom: t.s(24) }}
          renderSectionHeader={({ section }) =>
            section.title ? (
              <Text style={{ color: t.c.textFaint, fontSize: t.f(12), fontWeight: "700", letterSpacing: 0.6, textTransform: "uppercase", paddingHorizontal: t.s(16), paddingTop: t.s(18), paddingBottom: t.s(6) }}>
                {section.title}
              </Text>
            ) : (
              <View style={{ height: t.s(8) }} />
            )
          }
          renderItem={({ item }) => {
            const n = unread[`c:${item.serverId}:${item.id}`] ?? 0;
            const pings = mentions[`c:${item.serverId}:${item.id}`] ?? 0;
            const active = item.id === activeChannelId;
            const voice = item.kind === "voice";
            const inCall = voice ? Object.values(voiceStates[item.id] ?? {}) : [];
            const chanMuted = (chanPrefs[`c:${item.serverId}:${item.id}`]?.mutedUntil ?? 0) > Date.now();
            return (
              <View>
              <Pressable
                onPress={() => onOpen(item)}
                onLongPress={() => setMenuFor(item)}
                delayLongPress={350}
                style={({ pressed }) => ({
                  flexDirection: "row", alignItems: "center", gap: t.s(10), marginHorizontal: t.s(8), paddingHorizontal: t.s(10),
                  minHeight: t.s(44), borderRadius: t.s(10), backgroundColor: active ? t.c.surfaceAlt : pressed ? t.c.surfaceAlt : "transparent",
                  opacity: chanMuted && !active ? 0.45 : 1,
                })}
                accessibilityRole="button"
                accessibilityLabel={`${voice ? "Voice channel" : "Channel"} ${item.name}${pings ? `, ${pings} ${pings === 1 ? "mention" : "mentions"}` : n ? ", unread" : ""}`}
              >
                <Icon
                  name={(channelIcon(item.icon) ?? (voice ? "volume-medium-outline" : item.kind === "stats" ? "stats-chart-outline" : "chatbox-outline")) as IconName}
                  size={19}
                  color={item.iconColor ?? (n || active ? t.c.text : t.c.textFaint)}
                />
                <Text style={{ flex: 1, color: n || active ? t.c.text : t.c.textMuted, fontSize: t.f(15.5), fontWeight: n ? "700" : "500" }} numberOfLines={1}>
                  {item.name}
                </Text>
                {voice && myCall === item.id ? <Icon name="radio-outline" size={16} color={t.c.success} /> : null}
                <Badge count={pings} />
              </Pressable>
              {inCall.map((p) => (
                <View key={p.id} style={{ flexDirection: "row", alignItems: "center", gap: t.s(8), marginLeft: t.s(46), paddingVertical: t.s(3) }}>
                  <View style={{ borderRadius: 99, borderWidth: 2, borderColor: p.speaking ? t.c.success : "transparent" }}>
                    <Avatar name={p.name} url={p.avatarUrl} size={20} />
                  </View>
                  <Text style={{ flex: 1, color: t.c.textMuted, fontSize: t.f(13.5) }} numberOfLines={1}>
                    {p.name}
                  </Text>
                  {p.muted ? <Icon name="mic-off" size={13} color={t.c.textFaint} style={{ marginRight: t.s(16) }} /> : null}
                </View>
              ))}
              </View>
            );
          }}
          ListEmptyComponent={<EmptyState icon="chatbox-outline" title="No channels you can see" />}
        />
      )}
    </View>
  );
}

export function ConversationList({ onOpen, activeId }: { onOpen: (c: Conversation) => void; activeId?: Id }) {
  const t = useTheme();
  const conversations = useChat((s) => s.conversations);
  const status = useChat((s) => s.conversationsStatus);
  const error = useChat((s) => s.conversationsError);
  const load = useChat((s) => s.loadConversations);
  const unread = useChat((s) => s.unread);
  const me = useChat((s) => s.me);
  const presence = usePeople((s) => s.presence);
  const clock24 = useSettings((s) => s.clock24);
  const [q, setQ] = useState("");

  const data = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return needle ? conversations.filter((c) => c.name.toLowerCase().includes(needle) || c.members.some((m) => m.username.toLowerCase().includes(needle))) : conversations;
  }, [conversations, q]);

  if (status === "error" && !conversations.length) {
    return (
      <EmptyState icon="cloud-offline-outline" title="Couldn't load your messages" body={error}>
        <Button title="Try again" icon="refresh" onPress={load} />
      </EmptyState>
    );
  }
  if (status === "loading" && !conversations.length) return <Loading />;

  return (
    <FlatList
      data={data}
      keyExtractor={(c) => c.id}
      style={{ backgroundColor: t.c.surface }}
      keyboardShouldPersistTaps="handled"
      refreshControl={<RefreshControl refreshing={status === "loading"} onRefresh={load} tintColor={t.c.textMuted} />}
      ListHeaderComponent={
        <View style={{ padding: t.s(12) }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: t.s(8), backgroundColor: t.c.surfaceAlt, borderRadius: t.s(12), paddingHorizontal: t.s(12), minHeight: t.s(40) }}>
            <Icon name="search" size={17} color={t.c.textFaint} />
            <TextInput
              value={q}
              onChangeText={setQ}
              placeholder="Find a conversation"
              placeholderTextColor={t.c.textFaint}
              style={{ flex: 1, color: t.c.text, fontSize: t.f(15), paddingVertical: t.s(8) }}
              autoCorrect={false}
              autoCapitalize="none"
              clearButtonMode="while-editing"
            />
          </View>
        </View>
      }
      renderItem={({ item }) => {
        const n = unread[`d:${item.id}`] ?? 0;
        const active = item.id === activeId;
        return (
          <Pressable
            onPress={() => onOpen(item)}
            onLongPress={() => {
              const toggle = () => setDmMuted(item.id, !item.muted).then(() => toast(item.muted ? `Unmuted ${item.name}` : `Muted ${item.name}`));
              if (Platform.OS === "web") return void toggle();
              Alert.alert(item.name, undefined, [
                { text: item.muted ? "Unmute" : "Mute notifications", onPress: () => void toggle() },
                ...(item.members.length > 2
                  ? [{
                      text: "Leave group",
                      style: "destructive" as const,
                      onPress: () =>
                        Alert.alert(`Leave ${item.name}?`, "You won't get its messages unless someone adds you back.", [
                          { text: "Cancel", style: "cancel" },
                          { text: "Leave", style: "destructive", onPress: () => void leaveGroup(item.id).catch(() => toast("Couldn't leave the group.")) },
                        ]),
                    }]
                  : []),
                { text: "Cancel", style: "cancel" },
              ]);
            }}
            delayLongPress={350}
            style={({ pressed }) => ({
              flexDirection: "row", alignItems: "center", gap: t.s(12), paddingHorizontal: t.s(16), paddingVertical: t.s(10),
              backgroundColor: active || pressed ? t.c.surfaceAlt : "transparent",
            })}
            accessibilityRole="button"
          >
            {/* One-to-one DMs show the other person's online status. */}
            <PresenceAvatar
              name={item.name}
              url={item.avatarUrl}
              size={48}
              ring={active ? t.c.surfaceAlt : t.c.surface}
              presence={item.members.length === 2 ? presence[item.members.find((m) => m.id !== me?.id)?.id ?? ""] : undefined}
            />
            <View style={{ flex: 1, minWidth: 0 }}>
              <View style={{ flexDirection: "row", alignItems: "baseline", gap: t.s(8) }}>
                <Text style={{ flex: 1, color: t.c.text, fontSize: t.f(16), fontWeight: n ? "800" : "600" }} numberOfLines={1}>
                  {item.name}
                </Text>
                {item.muted ? <Icon name="notifications-off-outline" size={14} color={t.c.textFaint} /> : null}
                <Text style={{ color: n ? t.c.text : t.c.textFaint, fontSize: t.f(12) }}>{shortStamp(item.lastActivity, clock24)}</Text>
              </View>
              <View style={{ flexDirection: "row", alignItems: "center", gap: t.s(8), marginTop: t.s(2) }}>
                <Text style={{ flex: 1, color: n ? t.c.text : t.c.textMuted, fontSize: t.f(14) }} numberOfLines={1}>
                  {item.lastMessagePreview ? previewOf(item.lastMessagePreview) : item.members.length > 2 ? `${item.members.length} members` : " "}
                </Text>
                <Badge count={n} />
              </View>
            </View>
          </Pressable>
        );
      }}
      ListEmptyComponent={
        status === "ready" ? <EmptyState icon="chatbubbles-outline" title={q ? "No matches" : "No messages yet"} body={q ? undefined : "Your direct messages and group chats show up here."} /> : undefined
      }
    />
  );
}
